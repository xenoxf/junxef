/**
 * End-to-end smoke test against a REAL OpenRouter key using only free models.
 * Start the backend first: node back/dist/main.js
 */
import { readFileSync } from "node:fs";

const env = Object.fromEntries(
  readFileSync(".env", "utf8")
    .split("\n")
    .filter((line) => line.trim() && !line.trim().startsWith("#"))
    .map((line) => {
      const index = line.indexOf("=");
      return [line.slice(0, index).trim(), line.slice(index + 1).trim().replace(/^["']|["']$/g, "")];
    }),
);
process.env.OPENROUTER_API_KEY = env.OPENROUTER_API_KEY;
for (const key of ["PLANNING_MODEL", "BUILDING_MODEL", "REVIEW_MODEL", "FALLBACK_MODELS"]) {
  if (env[key]) process.env[key] = env[key];
}

const API = process.env.TEST_API ?? "http://127.0.0.1:3001/api/v1";
const jar = new Map();

function collectCookies(response) {
  for (const raw of response.headers.getSetCookie?.() ?? []) {
    const [pair] = raw.split(";");
    const [name, value] = pair.split("=");
    jar.set(name, value);
  }
}

async function call(path, { method = "GET", body } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (jar.size) headers.Cookie = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
  if (!["GET", "HEAD"].includes(method)) {
    headers["x-csrf-token"] = jar.get("junxef_csrf") ?? "";
  }
  const response = await fetch(`${API}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  collectCookies(response);
  const text = await response.text();
  if (!response.ok) throw new Error(`${response.status} ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}

await call("/auth/guest", { method: "POST", body: {} });

const PROMPTS = [
  "Quiero aprender a regatear como Messi, en cámara lenta",
  "Explícame el entrelazamiento cuántico con una animación",
  "Muestra paso a paso cómo se deriva una función",
  "Repite la explicación anterior, pero más despacio y acércate al detalle",
];

let failures = 0;
for (const [index, prompt] of PROMPTS.entries()) {
  const started = Date.now();
  const conversation = await call("/conversations", { method: "POST", body: { title: `Prueba ${index + 1}` } });
  const run = await call(`/conversations/${conversation.id}/messages`, {
    method: "POST",
    body: { text: prompt },
  });

  let events = [];
  const deadline = Date.now() + 180_000;
  while (Date.now() < deadline) {
    events = await call(`/runs/${run.runId}/events`);
    if (events.some((event) => event.type === "done")) break;
    await new Promise((resolve) => setTimeout(resolve, 700));
  }

  const detail = await call(`/conversations/${conversation.id}`);
  const world = detail.world ?? {};
  const steps = events.filter((event) => event.type === "step");
  const tools = steps.map((event) => event.call.name);
  const failed = steps.filter((event) => event.type === "step" && !event.result.ok);
  const errors = events.filter((event) => event.type === "error");
  const ok =
    events.some((event) => event.type === "done") &&
    Object.keys(world.entities ?? {}).length > 0 &&
    (world.narration ?? []).length > 0 &&
    errors.length === 0 &&
    failed.length === 0;

  if (!ok) failures++;
  console.log(
    `${ok ? "PASS" : "FAIL"} | ${prompt.slice(0, 52)} | ${((Date.now() - started) / 1000).toFixed(1)}s | ` +
      `rev=${world.revision ?? 0} entities=${Object.keys(world.entities ?? {}).length} ` +
      `narration=${(world.narration ?? []).length} tools=${tools.join(",")} failed=${failed.length} errors=${errors.length}`,
  );
  if (failed.length) {
    console.log("  failed:", failed.slice(0, 3).map((event) => `${event.call.name}: ${event.result.error?.message}`).join(" | "));
  }
  if (errors.length) console.log("  errors:", errors.map((event) => event.message).slice(0, 2).join(" | "));
}

console.log(failures === 0 ? "ALL_LLM_SMOKES_PASSED" : `${failures}_LLM_SMOKES_FAILED`);
process.exit(failures === 0 ? 0 : 1);
