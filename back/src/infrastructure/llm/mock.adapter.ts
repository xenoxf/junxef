import { Injectable } from "@nestjs/common";
import type { LlmMessage, LlmPort, LlmRequest, LlmResponse } from "../../domain/llm-port";

/** Deterministic local agent used when no API key is configured. */
@Injectable()
export class MockLlmAdapter implements LlmPort {
  readonly kind = "mock" as const;

  async act(request: LlmRequest): Promise<LlmResponse> {
    const names = new Set(
      request.tools
        .map((tool) => (tool as { function?: { name?: string } }).function?.name)
        .filter((name): name is string => Boolean(name)),
    );
    const goal = String(
      request.messages
        .filter((message) => message.role === "user")
        .map((message) => (typeof message.content === "string" ? message.content : ""))
        .at(-1) ?? "Aprender algo nuevo",
    ).slice(0, 140);

    let toolCalls: LlmResponse["toolCalls"] = [];
    if (names.has("plan.write")) {
      toolCalls = [
        {
          id: "mock-plan",
          name: "plan.write",
          args: {
            goal,
            steps: [
              { title: "Preparar la escena", intent: "Crear los componentes base" },
              { title: "Mostrar el detalle", intent: "Animar y resaltar el punto clave" },
              { title: "Explicar", intent: "Narrar con voz en cámara lenta" },
            ],
          },
        },
      ];
    } else if (names.has("component.create")) {
      toolCalls = [
        {
          id: "mock-bubble",
          name: "component.create",
          args: {
            name: "speechBubble",
            props: { text: goal, tail: "left", tone: "accent" },
            at: { x: 200, y: 160 },
          },
        },
        {
          id: "mock-narrate",
          name: "narrate.say",
          args: { text: `Vamos a ver: ${goal}. Fíjate en el movimiento.` },
        },
      ];
    } else if (names.has("component.list")) {
      toolCalls = [{ id: "mock-list", name: "component.list", args: { query: "bubble", format: "concise" } }];
    } else if (names.has("narrate.say")) {
      toolCalls = [
        {
          id: "mock-narrate-2",
          name: "narrate.say",
          args: { text: "Ahora míralo en cámara lenta y repite el gesto." },
        },
      ];
    } else {
      toolCalls = [{ id: "mock-done", name: "step.done", args: { summary: "Lección lista" } }];
    }

    const tool_calls = toolCalls.map((call) => ({
      id: call.id,
      type: "function" as const,
      function: { name: call.name, arguments: JSON.stringify(call.args) },
    }));
    const rawAssistantMessage: LlmMessage = { role: "assistant", content: "", tool_calls };
    return { toolCalls, rawAssistantMessage };
  }
}
