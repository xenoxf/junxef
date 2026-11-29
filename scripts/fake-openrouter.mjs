/**
 * Local OpenRouter-compatible LLM for deterministic regression testing.
 *
 * The same server also exposes the tiny SearXNG JSON endpoint used by
 * `web.search`, so the eval can exercise web evidence without external
 * services. Tool names arriving here are already sanitized (`math.plot` ->
 * `math_plot`); the OpenRouter adapter maps them back before execution.
 */
import { createServer } from "node:http";

const PORT = Number(process.env.FAKE_PORT ?? 4100);
const failuresRemaining = Number(process.env.FAKE_429_TIMES ?? 0);
let chatRequests = 0;

const NEXT_PHASE = {
  planning: "storyboard",
  storyboard: "building",
  building: "narrating",
  narrating: "reviewing",
  reviewing: "reviewing",
};

/** Detects the backend agent phase from the tools offered in the request. */
function phaseFor(names) {
  if (names.has("plan_write")) return "planning";
  if (names.has("world_branch")) return "reviewing";
  if (names.has("component_create")) return "building";
  if (names.has("camera_set") || names.has("timeline_control")) return "narrating";
  if (names.has("narrate_say") || names.has("plan_update")) return "storyboard";
  return "planning";
}

/** Reconstructs how many turns of the current phase already happened. */
function turnsInPhase(messages, currentPhase) {
  let phase = "planning";
  let turns = 0;
  for (const message of messages) {
    if (message?.role !== "assistant" || !Array.isArray(message.tool_calls)) continue;
    if (phase === currentPhase) turns++;
    const name = message.tool_calls[0]?.function?.name ?? "";
    if (name === "step_done") phase = NEXT_PHASE[phase] ?? phase;
  }
  return turns;
}

function firstUserText(messages) {
  for (const message of messages) {
    if (message?.role !== "user") continue;
    if (typeof message.content === "string") return message.content;
    const parts = Array.isArray(message.content) ? message.content : [];
    const text = parts.find((part) => part?.type === "text")?.text;
    if (typeof text === "string") return text;
  }
  return "";
}

function scenarioFor(goal) {
  const text = goal.toLowerCase();
  if (/deriv|gráfic|funcion|función|sin\(/.test(text)) return "math";
  if (/fusión|nuclear|fuentes|investiga/.test(text)) return "web";
  if (/entrelaz|cuánt|animaci/.test(text)) return "quantum";
  if (/cámara|despacio|acércate|acercar|zoom/.test(text)) return "camera";
  return "generic";
}

const BUILDING_TOOL = {
  math: "math_plot",
  web: "web_search",
  quantum: "component_create",
  camera: "camera_set",
  generic: "component_create",
};

/** Scripted calls: every phase does real work and finishes with step_done. */
function scriptFor(phase, scenario) {
  switch (phase) {
    case "planning":
      return ["plan_write", "step_done"];
    case "storyboard":
      return ["narrate_say", "narrate_say", "step_done"];
    case "building":
      return [BUILDING_TOOL[scenario] ?? "component_create", "component_create", "step_done"];
    case "narrating":
      return ["camera_set", "step_done"];
    default:
      return ["component_list", "step_done"];
  }
}

/** Arguments chosen so each tool leaves verifiable evidence in the world. */
const ARGUMENTS = {
  plan_write: (goal) => ({
    goal: goal || "Explicar el tema con una animación",
    language: "es",
    steps: [
      { title: "Preparar escena", intent: "Crear los componentes y la narración" },
      { title: "Explicar", intent: "Animar con cámara lenta y verificar el resultado" },
    ],
  }),
  narrate_say: (_goal, turn) => ({
    text:
      turn === 0
        ? "Vamos a ver el tema paso a paso con calma."
        : "Fíjate ahora en el detalle y en cómo cambia.",
    language: "es-ES",
  }),
  math_plot: () => ({
    expression: "sin(x)",
    domain: [0, 6.283],
    samples: 120,
    at: { x: 160, y: 140 },
  }),
  web_search: (goal) => ({
    query: (goal || "fusión nuclear fuentes").slice(0, 200),
    limit: 2,
    language: "es",
  }),
  web_open: () => ({ url: "https://example.org/wiki/fusion" }),
  camera_set: () => ({
    x: 320,
    y: 200,
    zoom: 1.6,
    durationMs: 800,
    atMs: 1200,
  }),
  timeline_control: () => ({ action: "rate", value: 0.5 }),
  world_rewind: () => ({ revision: 0 }),
  world_branch: () => ({ name: "alternativa" }),
  component_create: () => ({
    name: "speechBubble",
    props: { text: "Mira el detalle con calma", tail: "left", tone: "accent" },
    at: { x: 240, y: 180 },
  }),
  component_list: () => ({ format: "concise", query: "bubble" }),
  component_describe: () => ({ name: "speechBubble" }),
  world_screenshot: () => ({}),
  world_describe: () => ({}),
  entity_query: () => ({ component: "functionPlot", limit: 5 }),
  timeline_status: () => ({}),
  step_done: () => ({ summary: "Lección lista" }),
  plan_update: () => ({ stepIndex: 0, patch: { intent: "Explicar con apoyo visual" } }),
  memory_remember: () => ({ key: "ritmo", value: "cámara lenta", scope: "session" }),
  memory_recall: () => ({ query: "ritmo" }),
  text_create: () => ({ text: "$f'(x)$", at: { x: 200, y: 120 }, fontSize: 22 }),
  scene_background: () => ({ background: "#0b1020" }),
};

function chooseTool(payload) {
  const names = new Set(
    (payload.tools ?? []).map((tool) => tool?.function?.name).filter(Boolean),
  );
  const messages = Array.isArray(payload.messages) ? payload.messages : [];
  const goal = firstUserText(messages);
  const scenario = scenarioFor(goal);
  const phase = phaseFor(names);
  const turn = turnsInPhase(messages, phase);
  const script = scriptFor(phase, scenario);
  const available = (name) => names.has(name) && typeof ARGUMENTS[name] === "function";

  const candidates = [script[turn], ...script.slice(turn + 1)].filter(Boolean);
  const chosen =
    candidates.find(available) ??
    ["step_done", "component_list", "world_describe"].find(available) ??
    [...names].find(available) ??
    "step_done";

  return { name: chosen, args: ARGUMENTS[chosen](goal, turn) };
}

const server = createServer((request, response) => {
  const url = new URL(request.url ?? "/", `http://127.0.0.1:${PORT}`);

  // Minimal SearXNG JSON API so `web.search` returns real, citable results.
  if (url.pathname === "/search") {
    const query = url.searchParams.get("q") ?? "fusión nuclear";
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(
      JSON.stringify({
        results: [
          {
            title: `Fusión nuclear: visión general (${query})`,
            url: "https://example.org/wiki/fusion",
            content: "La fusión nuclear une núcleos ligeros y libera energía.",
            engine: "fake",
          },
          {
            title: "Fuentes sobre la energía de fusión",
            url: "https://example.org/energia/fusion",
            content: "Dos fuentes explican el principio de la fusión nuclear.",
            engine: "fake",
          },
        ],
      }),
    );
    return;
  }

  // OpenRouter's base URL usually includes `/api/v1`, so accept both paths.
  if (!url.pathname.endsWith("/chat/completions")) {
    response.writeHead(404, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ error: { message: "Not found" } }));
    return;
  }

  chatRequests++;
  if (chatRequests <= failuresRemaining) {
    console.log(`fake-openrouter: simulated 429 #${chatRequests}`);
    response.writeHead(429, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ error: { message: "Rate limit exceeded (simulated)" } }));
    return;
  }

  let body = "";
  request.on("data", (chunk) => (body += chunk));
  request.on("end", () => {
    let payload;
    try {
      payload = JSON.parse(body);
    } catch {
      response.writeHead(400).end("{}");
      return;
    }
    const call = chooseTool(payload);

    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(
      JSON.stringify({
        id: "chatcmpl-local",
        object: "chat.completion",
        model: payload.model,
        choices: [
          {
            index: 0,
            finish_reason: "tool_calls",
            message: {
              role: "assistant",
              content: "",
              tool_calls: [
                {
                  id: `call_local_${chatRequests}`,
                  type: "function",
                  function: { name: call.name, arguments: JSON.stringify(call.args) },
                },
              ],
            },
          },
        ],
        usage: { prompt_tokens: 100, completion_tokens: 40 },
      }),
    );
  });
});

server.listen(PORT, "127.0.0.1", () => {
  console.log("fake-openrouter listening");
});
