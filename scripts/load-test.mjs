/**
 * Prueba de carga mínima, sin dependencias nuevas: mide el flujo completo
 * POST /conversations/:id/messages + SSE hasta `done` con N usuarios en
 * paralelo. Solo registra contadores y latencias (no prompts ni contenido),
 * coherente con la política "sin analítica".
 *
 * Uso:
 *   node scripts/load-test.mjs                       # 10 usuarios contra :3001
 *   USERS=25 BASE_URL=http://127.0.0.1:3001/api/v1 node scripts/load-test.mjs
 *
 * Cada usuario virtual crea su propia sesión de invitado y conversación, abre
 * el SSE antes de enviar el mensaje y espera el evento `done`. La cuenta de
 * rate limit es por IP: si USERS es alto, el backend puede devolver 429 y eso
 * forma parte de la medida. Para comparar latencias puras, ejecuta contra una
 * instancia dedicada con el rate limit relajado.
 */
import { performance } from "node:perf_hooks";

const baseUrl = (process.env.BASE_URL ?? "http://127.0.0.1:3001/api/v1").replace(/\/$/, "");
const users = positiveInt("USERS", 10);
const prompt = process.env.PROMPT ?? "Explica en dos frases qué es una derivada";
const sseTimeoutMs = positiveInt("SSE_TIMEOUT_MS", 60_000);
const requestTimeoutMs = positiveInt("REQUEST_TIMEOUT_MS", 15_000);

function positiveInt(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) throw new Error(`${name} debe ser un entero ≥ 1`);
  return value;
}

if (process.argv.includes("--help")) {
  console.log("Uso: USERS=10 BASE_URL=http://127.0.0.1:3001/api/v1 node scripts/load-test.mjs");
  process.exit(0);
}

const now = () => performance.now();
const round = (value) => Math.round(value * 10) / 10;

function cookieHeader(response) {
  return (response.headers.getSetCookie?.() ?? [])
    .map((cookie) => cookie.split(";", 1)[0])
    .join("; ");
}

function cookieValue(cookies, name) {
  const found = cookies
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  return found ? found.slice(name.length + 1) : null;
}

async function jsonRequest(path, { method = "GET", cookies, csrf, body } = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), requestTimeoutMs);
  try {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        ...(cookies ? { Cookie: cookies } : {}),
        ...(csrf ? { "x-csrf-token": csrf } : {}),
        ...(body ? { "Content-Type": "application/json" } : {}),
        Accept: "application/json",
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: controller.signal,
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`${method} ${path}: HTTP ${response.status} ${text.slice(0, 120)}`);
    return {
      data: text ? JSON.parse(text) : null,
      cookies: cookies ?? cookieHeader(response),
    };
  } finally {
    clearTimeout(timeout);
  }
}

/** Lee el stream SSE hasta `done`/`error` o timeout, midiendo desde `startedAt`. */
async function consumeSse(path, cookies, startedAt) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), sseTimeoutMs);
  let reader = null;
  try {
    const response = await fetch(`${baseUrl}${path}`, {
      headers: { Cookie: cookies, Accept: "text/event-stream" },
      signal: controller.signal,
    });
    if (!response.ok || !response.body) {
      throw new Error(`GET ${path}: HTTP ${response.status}`);
    }
    reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let firstEventMs = null;
    let lastEvent = null;
    let outcome = "timeout";

    outer: while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = frames.pop() ?? "";
      for (const frame of frames) {
        const event = frame
          .split(/\r?\n/)
          .filter((line) => line.startsWith("event:"))
          .map((line) => line.slice(6).trim())[0];
        if (!event) continue;
        if (firstEventMs === null) firstEventMs = round(now() - startedAt);
        lastEvent = event;
        if (event === "done" || event === "error") {
          outcome = event;
          break outer;
        }
      }
    }
    return {
      ok: outcome === "done",
      outcome,
      lastEvent,
      firstEventMs,
      doneMs: outcome === "done" ? round(now() - startedAt) : null,
    };
  } catch (error) {
    return {
      ok: false,
      outcome: error?.name === "AbortError" ? "timeout" : "network-error",
      message: String(error?.message ?? error).slice(0, 160),
      firstEventMs: null,
      doneMs: null,
    };
  } finally {
    clearTimeout(timeout);
    await reader?.cancel().catch(() => undefined);
    controller.abort();
  }
}

async function virtualUser(index) {
  const startedAt = now();
  const timings = {};
  try {
    const guest = await jsonRequest("/auth/guest", { method: "POST" });
    timings.guestMs = round(now() - startedAt);
    const csrf = cookieValue(guest.cookies, "junxef_csrf");
    if (!csrf) throw new Error("sin cookie junxef_csrf");

    const conversation = await jsonRequest("/conversations", {
      method: "POST",
      cookies: guest.cookies,
      csrf,
    });
    timings.conversationMs = round(now() - startedAt);
    const id = conversation.data?.id ?? conversation.data?.conversation?.id;
    if (!id) throw new Error("POST /conversations no devolvió id");

    const postStartedAt = now();
    const posted = await jsonRequest(`/conversations/${id}/messages`, {
      method: "POST",
      cookies: guest.cookies,
      csrf,
      body: { text: prompt },
    });
    timings.postMs = round(now() - postStartedAt);
    if (!posted.data?.accepted) throw new Error("POST /messages no fue aceptado (202)");

    // SSE es reanudable desde after=0: abrirlo después del POST no pierde
    // eventos y evita dejar una petición colgada si el POST falla.
    const sse = await consumeSse(`/conversations/${id}/stream?after=0`, guest.cookies, postStartedAt);
    return { index, ok: sse.ok, outcome: sse.outcome, ...timings, ...sse };
  } catch (error) {
    return {
      index,
      ok: false,
      outcome: "setup-error",
      message: String(error?.message ?? error).slice(0, 160),
      ...timings,
      firstEventMs: null,
      doneMs: null,
    };
  }
}

function stats(values) {
  const valid = values.filter((value) => typeof value === "number").sort((a, b) => a - b);
  if (valid.length === 0) return null;
  const at = (p) => valid[Math.min(valid.length - 1, Math.ceil(p * valid.length) - 1)];
  return { n: valid.length, p50: round(at(0.5)), p95: round(at(0.95)), max: round(valid.at(-1)) };
}

const wallStart = now();
const results = await Promise.all(Array.from({ length: users }, (_, index) => virtualUser(index)));
const wallMs = round(now() - wallStart);
const failed = results.filter((result) => !result.ok);

console.log(
  JSON.stringify(
    {
      at: new Date().toISOString(),
      config: { baseUrl, users, sseTimeoutMs, requestTimeoutMs },
      wallMs,
      successful: users - failed.length,
      failed: failed.length,
      latenciesMs: {
        guest: stats(results.map((r) => r.guestMs)),
        conversation: stats(results.map((r) => r.conversationMs)),
        postMessages: stats(results.map((r) => r.postMs)),
        firstSseEvent: stats(results.map((r) => r.firstEventMs)),
        runDone: stats(results.map((r) => r.doneMs)),
      },
      failures: failed.map((r) => ({ index: r.index, outcome: r.outcome, message: r.message })),
    },
    null,
    2,
  ),
);

process.exitCode = failed.length > 0 ? 1 : 0;
