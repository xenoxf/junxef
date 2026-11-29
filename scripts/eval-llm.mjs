/**
 * Eval de calidad con LLM real (o con el servidor fake OpenRouter).
 * Requiere backend en marcha: node back/dist/main.js
 *
 * Rubric por caso (100 puntos):
 *   done 20 · entidades 10 · narración 10 · sin fallos 20
 *   herramienta específica 20 · evidencia en el mundo 10 · tiempo 10
 *
 * Un caso sólo aprueba si llega a 90 Y suma puntos tanto en "herramienta
 * específica" como en "evidencia": el total por sí solo puede esconder un
 * falso positivo cuando el modelo nunca llamó la herramienta bajo prueba.
 */
import { existsSync, readFileSync } from "node:fs";

const THRESHOLD = 90;

if (existsSync(".env")) {
  const env = Object.fromEntries(
    readFileSync(".env", "utf8")
      .split("\n")
      .filter((line) => line.trim() && !line.trim().startsWith("#"))
      .map((line) => {
        const index = line.indexOf("=");
        return [line.slice(0, index).trim(), line.slice(index + 1).trim().replace(/^["']|["']$/g, "")];
      }),
  );
  process.env.OPENROUTER_API_KEY ??= env.OPENROUTER_API_KEY;
  for (const key of ["PLANNING_MODEL", "BUILDING_MODEL", "REVIEW_MODEL", "FALLBACK_MODELS"]) {
    if (env[key]) process.env[key] = env[key];
  }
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
  if (jar.size) headers.Cookie = [...jar].map(([key, value]) => `${key}=${value}`).join("; ");
  if (!["GET", "HEAD"].includes(method)) headers["x-csrf-token"] = jar.get("junxef_csrf") ?? "";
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

const CASES = [
  {
    goal: "Explícame cómo se deriva una función con un gráfico de sin(x)",
    tool: "math.plot",
    evidence: (world) => Object.values(world.entities ?? {}).some((entity) => entity.meta?.component === "functionPlot"),
  },
  {
    goal: "Investiga qué es la fusión nuclear y cita dos fuentes web",
    tool: "web.search",
    evidence: (_world, steps) => steps.some((event) => Array.isArray(event.result?.data?.results) && event.result.data.results.length > 0),
  },
  {
    goal: "Muestra el entrelazamiento cuántico con una animación y ecuaciones",
    tool: "component.create",
    evidence: (world) => (world.narration ?? []).length >= 2,
  },
  {
    goal: "Repite la explicación anterior más despacio y acerca la cámara",
    tool: "camera.set",
    evidence: (world) => (world.cameraCues ?? []).length > 0 || (world.camera?.zoom ?? 1) !== 1,
  },
];

await call("/auth/guest", { method: "POST", body: {} });
let total = 0;
let failures = 0;

for (const [index, testCase] of CASES.entries()) {
  const started = Date.now();
  const conversation = await call("/conversations", { method: "POST", body: { title: `Eval ${index + 1}` } });
  const run = await call(`/conversations/${conversation.id}/messages`, { method: "POST", body: { text: testCase.goal } });
  let events = [];
  const deadline = Date.now() + 180_000;
  while (Date.now() < deadline) {
    events = await call(`/runs/${run.runId}/events`);
    if (events.some((event) => event.type === "done" || event.type === "error")) break;
    await new Promise((resolve) => setTimeout(resolve, 700));
  }
  const world = (await call(`/conversations/${conversation.id}`)).world ?? {};
  const steps = events.filter((event) => event.type === "step");
  const errors = events.filter((event) => event.type === "error");
  const failed = steps.filter((event) => !event.result?.ok);
  const seconds = (Date.now() - started) / 1000;

  const breakdown = {
    done: events.some((event) => event.type === "done") ? 20 : 0,
    entities: Object.keys(world.entities ?? {}).length > 0 ? 10 : 0,
    narration: (world.narration ?? []).length > 0 ? 10 : 0,
    "sin fallos": errors.length === 0 && failed.length === 0 ? 20 : 0,
    "herramienta específica": steps.some(
      (event) => event.call?.name === testCase.tool || event.call?.name === testCase.tool.replaceAll(".", "_"),
    )
      ? 20
      : 0,
    evidencia: testCase.evidence(world, steps) ? 10 : 0,
    tiempo: seconds < 120 ? 10 : 0,
  };
  const score = Object.values(breakdown).reduce((sum, points) => sum + points, 0);
  const hasTool = breakdown["herramienta específica"] > 0;
  const hasEvidence = breakdown.evidencia > 0;
  const ok = score >= THRESHOLD && hasTool && hasEvidence;
  const reasons = [];
  if (score < THRESHOLD) reasons.push(`total ${score}<${THRESHOLD}`);
  if (!hasTool) reasons.push(`sin la herramienta ${testCase.tool}`);
  if (!hasEvidence) reasons.push("sin evidencia en el mundo");

  total += score;
  if (!ok) failures++;
  const detail = Object.entries(breakdown)
    .map(([key, points]) => `${key}=${points}`)
    .join(" ");
  console.log(
    `${ok ? "PASS" : "FAIL"} ${score}/100 | ${testCase.goal.slice(0, 52)} | ${seconds.toFixed(1)}s | ${detail}`,
  );
  if (!ok) console.log(`  motivos: ${reasons.join("; ")}`);
  console.log(
    `  tool=${testCase.tool} entities=${Object.keys(world.entities ?? {}).length} ` +
      `narration=${(world.narration ?? []).length} cameraZoom=${world.camera?.zoom ?? 1} ` +
      `cameraCues=${(world.cameraCues ?? []).length} errors=${errors.length} failed=${failed.length}`,
  );
  if (errors.length) console.log("  errors:", errors.map((event) => event.message).slice(0, 2).join(" | "));
  if (failed.length) {
    console.log(
      "  failed:",
      failed.slice(0, 3).map((event) => `${event.call?.name}: ${event.result?.error?.message}`).join(" | "),
    );
  }
}

const average = Math.round(total / CASES.length);
console.log(`SCORE_AVG=${average}/100`);
console.log(failures === 0 ? "LLM_EVAL_PASSED" : `${failures}_LLM_EVAL_FAILED`);
process.exit(failures === 0 ? 0 : 1);
