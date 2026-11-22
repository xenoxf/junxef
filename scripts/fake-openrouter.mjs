/** Local OpenRouter-compatible LLM for deterministic regression testing. */
import { createServer } from "node:http";

const failuresRemaining = Number(process.env.FAKE_429_TIMES ?? 0);
let requestCount = 0;

const server = createServer((request, response) => {
  requestCount++;
  if (requestCount <= failuresRemaining) {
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
    const names = new Set(
      (payload.tools ?? []).map((tool) => tool?.function?.name).filter(Boolean),
    );
    let call;

    if (names.has("plan_write")) {
      call = {
        name: "plan_write",
        arguments: {
          goal: "Explicar el tema con una animación",
          steps: [
            { title: "Preparar escena", intent: "Crear componentes" },
            { title: "Explicar", intent: "Narrar con cámara lenta" },
          ],
        },
      };
    } else if (names.has("component_create")) {
      call = {
        name: "component_create",
        arguments: {
          name: "speechBubble",
          props: { text: "Mira el detalle con calma", tail: "left", tone: "accent" },
          at: { x: 240, y: 180 },
        },
      };
    } else if (names.has("component_list")) {
      call = { name: "component_list", arguments: { format: "concise", query: "bubble" } };
    } else if (names.has("narrate_say")) {
      call = { name: "narrate_say", arguments: { text: "Fíjate en el movimiento, ahora en cámara lenta." } };
    } else if (names.has("world_screenshot")) {
      call = { name: "world_screenshot", arguments: {} };
    } else if (names.has("step_done")) {
      call = { name: "step_done", arguments: { summary: "Lección lista" } };
    } else {
      call = { name: "step_done", arguments: {} };
    }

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
                  id: "call_local_1",
                  type: "function",
                  function: { name: call.name, arguments: JSON.stringify(call.arguments) },
                },
              ],
            },
          },
        ],
      }),
    );
  });
});

server.listen(Number(process.env.FAKE_PORT ?? 4100), "127.0.0.1", () => {
  console.log("fake-openrouter listening");
});
