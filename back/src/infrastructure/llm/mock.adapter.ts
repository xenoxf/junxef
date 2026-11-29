import { Injectable } from "@nestjs/common";
import type { AgentMode } from "@junxef/shared";
import { LlmAbortedError, type LlmMessage, type LlmPort, type LlmRequest, type LlmResponse } from "../../domain/llm-port";

type ToolCall = NonNullable<LlmResponse["toolCalls"]>[number];

/**
 * Deterministic local agent used when no API key is configured.
 *
 * It mirrors the real protocol: it reads the current phase from the system
 * context, performs that phase's work and closes it with `step.done`. The
 * runner owns the state machine; the model only decides the transition.
 */
@Injectable()
export class MockLlmAdapter implements LlmPort {
  readonly kind = "mock" as const;

  async act(request: LlmRequest, signal?: AbortSignal): Promise<LlmResponse> {
    if (signal?.aborted) throw new LlmAbortedError();
    // Yield once so a cancel arriving while the call is in flight is observed
    // before any deterministic work is returned.
    await Promise.resolve();
    if (signal?.aborted) throw new LlmAbortedError();

    const names = new Set(
      request.tools
        .map((tool) => (tool as { function?: { name?: string } }).function?.name)
        .filter((name): name is string => Boolean(name)),
    );
    const messages = request.messages.filter(
      (message): message is LlmMessage & { content: string } => typeof message.content === "string",
    );
    const system = messages.find((message) => message.role === "system")?.content ?? "";
    const phase = (/FASE ACTUAL:\s*(\w+)/.exec(system)?.[1] ?? "planning") as AgentMode;
    const goal = String(
      messages
        .filter((message) => message.role === "user")
        .map((message) => message.content)
        .at(-1) ?? "Aprender algo nuevo",
    ).slice(0, 140);

    const done = (next?: string): ToolCall => ({
      id: `mock-done-${phase}`,
      name: "step.done",
      args: next ? { next, summary: `Fase ${phase} completada` } : { summary: "Lección lista" },
    });

    let toolCalls: ToolCall[] = [];
    if (phase === "planning" && names.has("plan.write")) {
      toolCalls = [
        {
          id: "mock-plan",
          name: "plan.write",
          args: {
            goal,
            language: "es-ES",
            steps: [
              { title: "Preparar la escena", intent: "Crear los componentes base" },
              { title: "Mostrar el detalle", intent: "Animar y resaltar el punto clave" },
              { title: "Explicar", intent: "Narrar cada beat en su milisegundo" },
            ],
          },
        },
        done("storyboard"),
      ];
    } else if (phase === "storyboard" && names.has("narrate.say")) {
      toolCalls = [
        {
          id: "mock-story-1",
          name: "narrate.say",
          args: { text: `Vamos a ver: ${goal}.`, t: 0, language: "es-ES" },
        },
        {
          id: "mock-story-2",
          name: "narrate.say",
          args: { text: "Fíjate en el movimiento y en cómo cambia la forma.", t: 4200, language: "es-ES" },
        },
        done("building"),
      ];
    } else if (phase === "building" && names.has("component.create")) {
      toolCalls = [
        {
          id: "mock-bubble",
          name: "component.create",
          args: {
            id: "bubble_main",
            name: "speechBubble",
            props: { text: goal, tail: "left", tone: "accent" },
            at: { x: 320, y: 220 },
          },
        },
        {
          id: "mock-animate",
          name: "entity.animate",
          args: {
            id: "bubble_main",
            property: "opacity",
            keyframes: [
              { t: 0, value: 0 },
              { t: 900, value: 1 },
            ],
            durationMs: 900,
            startMs: 1200,
          },
        },
        {
          id: "mock-building-narrate",
          name: "narrate.say",
          args: { text: "Aquí aparece el elemento principal de la explicación.", t: 8600, language: "es-ES" },
        },
        done("narrating"),
      ];
    } else if (phase === "narrating" && names.has("camera.set")) {
      toolCalls = [
        {
          id: "mock-camera",
          name: "camera.set",
          args: { x: 480, y: 260, zoom: 1.3, durationMs: 1200, atMs: 9000 },
        },
        {
          id: "mock-highlight",
          name: "annotate.highlight",
          args: { id: "bubble_main", tone: "accent" },
        },
        done("reviewing"),
      ];
    } else {
      toolCalls = [
        ...(names.has("world.describe")
          ? [{ id: "mock-review", name: "world.describe" as const, args: {} }]
          : []),
        done(),
      ];
    }

    const tool_calls = toolCalls.map((call) => ({
      id: call.id,
      type: "function" as const,
      function: { name: call.name, arguments: JSON.stringify(call.args) },
    }));
    const rawAssistantMessage: LlmMessage = { role: "assistant", content: "", tool_calls };
    if (signal?.aborted) throw new LlmAbortedError();
    return { toolCalls, rawAssistantMessage };
  }
}
