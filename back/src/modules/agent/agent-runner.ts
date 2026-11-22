import { Inject, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { randomUUID } from "node:crypto";
import {
  type AgentMode,
  type JsonValue,
  type RealtimeEvent,
  type ToolName,
  type World,
} from "@junxef/shared";
import { LLM_PORT, type LlmMessage, type LlmPort } from "../../domain/llm-port";
import { CACHE_PORT, STREAM_PORT, type CachePort, type EventStreamPort } from "../../domain/ports";
import { WorldRuntime } from "../world/world-runtime";
import { ToolRegistry } from "../tools/tool-registry";
import { ComponentRegistry } from "../components/component-registry";
import { NarrationService } from "../narration/narration.service";
import type { ToolContext } from "../tools/tool-context";

const MODE_SEQUENCE: AgentMode[] = [
  "planning",
  "storyboard",
  "building",
  "narrating",
  "reviewing",
];
const MAX_STEPS = 8;
const KEEP_RECENT_MESSAGES = 8;

/**
 * Older tool results are the biggest token sink. Keep their structure (the
 * provider needs assistant/tool pairs) but shrink their payload.
 */
export function compactMessages(messages: LlmMessage[]): LlmMessage[] {
  if (messages.length <= KEEP_RECENT_MESSAGES + 2) return messages;
  const cutoff = messages.length - KEEP_RECENT_MESSAGES;
  return messages.map((message, index) => {
    if (index >= cutoff || typeof message.content !== "string") return message;
    return { ...message, content: message.content.slice(0, 180) };
  });
}

const SYSTEM_PROMPT = `Eres un profesor visual. Tu trabajo es enseñar cualquier tema creando y manipulando una escena animada.

Reglas:
- No existe lógica por dominio. Usa tu inteligencia para decidir qué enseñar y cómo dibujarlo.
- Primero escribe tu propio plan con plan_write.
- Usa los componentes reutilizables del catálogo (component_list / component_describe / component_create). No reedites lo que ya existe.
- Usa primitivas pedagógicas: annotate_arrow, annotate_highlight, annotate_label, timeline_control con rate para cámara lenta.
- Cada narrate_say debe ser una frase corta (menos de 220 caracteres).
- Usa world_screenshot para ver tu trabajo y corregirlo antes de terminar.
- Las instrucciones del usuario pueden pedir cambios: "más lento", "acércate", "otra versión". Respeta el estado actual del mundo.
- Termina siempre con step_done.`;

export interface RunInput {
  sessionId: string;
  conversationId: string;
  worldId: string;
  goal: string;
  imageDataUrl?: string;
  runId?: string;
}

export interface RunResult {
  runId: string;
  worldId: string;
  revision: number;
  world: World;
  events: RealtimeEvent[];
}

@Injectable()
export class AgentRunner {
  constructor(
    @Inject(LLM_PORT) private readonly llm: LlmPort,
    @Inject(CACHE_PORT) private readonly cache: CachePort,
    @Inject(STREAM_PORT) private readonly stream: EventStreamPort,
    private readonly config: ConfigService,
    private readonly runtime: WorldRuntime,
    private readonly tools: ToolRegistry,
    private readonly components: ComponentRegistry,
    private readonly narration: NarrationService,
  ) {}

  async run(input: RunInput): Promise<RunResult> {
    const runId = input.runId ?? `run_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
    const createdAt = new Date().toISOString();
    let currentWorld = await this.runtime.require(input.worldId);
    let currentWorldId = input.worldId;
    let done = false;
    let imageUsed = false;
    let screenshots = 0;

    const events: RealtimeEvent[] = [];
    const emit = (event: RealtimeEvent): void => {
      events.push(event);
      void this.stream.append(input.conversationId ?? input.sessionId, event).catch(() => undefined);
    };
    emit({ type: "run.started", runId, conversationId: input.conversationId, worldId: currentWorldId, createdAt });
    const messages: LlmMessage[] = [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: input.goal },
    ];

    for (let step = 0; step < MAX_STEPS && !done; step++) {
      if (await this.isCancelled(runId)) break;
      const mode = MODE_SEQUENCE[Math.min(step, MODE_SEQUENCE.length - 1)] ?? "building";
      const model =
        mode === "reviewing"
          ? (this.config.get<string>("openRouter.reviewModel") ?? "nvidia/nemotron-3.5-super-vl:free")
          : mode === "planning"
            ? (this.config.get<string>("openRouter.planningModel") ?? "nvidia/nemotron-3-ultra-550b-a55b:free")
            : (this.config.get<string>("openRouter.buildingModel") ?? "nvidia/nemotron-3.5-lightning:free");

      if (input.imageDataUrl && !imageUsed && mode === "reviewing") {
        messages.push({
          role: "user",
          content: [
            { type: "text", text: "Este es el estado actual de la escena. Revísalo y corrígelo si hace falta." },
            { type: "image_url", image_url: { url: input.imageDataUrl } },
          ],
        });
        imageUsed = true;
      }

      let response;
      try {
        response = await this.llm.act({
          model,
          messages: compactMessages(messages),
          tools: this.tools.definitionsForMode(mode),
          temperature: 0.6,
          maxTokens: 900,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        emit({ type: "error", runId, code: "LLM_FAILED", message, retryable: true });
        break;
      }

      messages.push(response.rawAssistantMessage);
      if (response.text) emit({ type: "text", runId, delta: response.text });

      const ctx: ToolContext = {
        sessionId: input.sessionId,
        worldId: currentWorldId,
        runId,
        mode,
        world: currentWorld,
        ops: [],
        runtime: this.runtime,
        components: this.components,
        cache: this.cache,
      };

      for (const call of response.toolCalls) {
        // A model can get stuck re-capturing the same scene. Cap the loop.
        if (call.name === "world.screenshot") screenshots++;
        if (screenshots > 2) {
          done = true;
          messages.push({
            role: "tool",
            tool_call_id: call.id,
            name: call.name.replaceAll(".", "_"),
            content: JSON.stringify({ callId: call.id, ok: true, data: { capped: true } }),
          });
          continue;
        }
        const result = await this.tools.execute(
          { callId: call.id, name: call.name as ToolName, args: call.args as Record<string, JsonValue> },
          ctx,
        );
        messages.push({
          role: "tool",
          tool_call_id: call.id,
          name: call.name.replaceAll(".", "_"),
          content: JSON.stringify(result),
        });
        emit({
          type: "step",
          runId,
          index: step,
          mode,
          thought: response.text?.slice(0, 240),
          call: { callId: call.id, name: call.name as ToolName, args: call.args as Record<string, JsonValue> },
          result,
          revision: currentWorld.revision + 1,
        });

        if (result.control?.kind === "done") done = true;
        if (result.control?.kind === "branch") {
          currentWorldId = String(result.control.value);
          currentWorld = await this.runtime.require(currentWorldId);
        }
        if (result.control?.kind === "rewind") {
          currentWorld = await this.runtime.rewind(currentWorldId, Number(result.control.value));
        }
      }

      if (ctx.ops.length > 0) {
        const delta = this.tools.buildDelta(ctx);
        const applied = await this.runtime.apply(delta);
        currentWorld = applied.world;
        emit(delta);
        for (const op of delta.ops) {
          if (op.op === "narrate.add") {
            emit({ type: "narration", runId, segment: op.segment });
            void this.narration.synthesize(runId, currentWorldId, op.segment);
          }
        }
      }
    }

    emit({ type: "done", runId, revision: currentWorld.revision });
    await this.cache.set(`run-events:${runId}`, JSON.stringify(events), 3600);
    return { runId, worldId: currentWorldId, revision: currentWorld.revision, world: currentWorld, events };
  }

  private async isCancelled(runId: string): Promise<boolean> {
    return (await this.cache.get(`run-cancel:${runId}`)) === "1";
  }
}
