import { describe, expect, it, vi } from "vitest";
import { ConflictException } from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";
import { MockLlmAdapter } from "../src/infrastructure/llm/mock.adapter";
import {
  LlmAbortedError,
  type LlmPort,
  type LlmRequest,
  type LlmResponse,
} from "../src/domain/llm-port";
import type { EventStreamPort, StreamEntry } from "../src/domain/ports";
import type { RealtimeEvent, ToolCall, ToolResult } from "@junxef/shared";
import { InMemoryCache } from "../src/infrastructure/redis/cache.adapter";
import { InMemoryEventStream } from "../src/infrastructure/events/memory-stream";
import { WorldRuntime } from "../src/modules/world/world-runtime";
import { ComponentRegistry } from "../src/modules/components/component-registry";
import { ToolRegistry } from "../src/modules/tools/tool-registry";
import type { ToolContext } from "../src/modules/tools/tool-context";
import {
  AgentRunner,
  compactMessages,
  type RunInput,
  type RunResult,
} from "../src/modules/agent/agent-runner";
import { AgentService } from "../src/modules/agent/agent.service";
import { ConversationStore } from "../src/infrastructure/postgres/conversation-store.js";

const config = {
  get: (key: string, fallback?: string) =>
    key === "openRouter.planningModel" ? "planning-model" : key === "openRouter.buildingModel" ? "building-model" : fallback,
} as unknown as ConfigService;

const makeRunner = (
  llm: LlmPort,
  stream: EventStreamPort = new InMemoryEventStream(),
  tools: ToolRegistry = new ToolRegistry(),
) => {
  const cache = new InMemoryCache();
  const runtime = new WorldRuntime(cache);
  const components = new ComponentRegistry();
  const narration = { synthesize: async () => undefined } as never;
  return {
    runner: new AgentRunner(llm, cache, stream, config, runtime, tools, components, narration),
    runtime,
    cache,
    tools,
    stream,
  };
};

const asResponse = (id: string, name: string, args: Record<string, unknown>): LlmResponse => ({
  toolCalls: [{ id, name, args }],
  rawAssistantMessage: {
    role: "assistant",
    content: "",
    tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }],
  },
});

describe("token budget", () => {
  it("exposes the full editing toolbox while keeping each turn bounded", () => {
    const definitions = new ToolRegistry().definitionsForMode("building");
    const names = definitions.map((definition) => (definition as { function: { name: string } }).function.name);
    expect(definitions.length).toBeLessThanOrEqual(40);
    for (const name of ["entity.group", "layer.create", "annotate.measure", "world.screenshot", "step.done"]) {
      expect(names).toContain(name);
    }
  });

  it("compacts only old tool payloads and keeps their JSON valid", () => {
    const payload = JSON.stringify({
      callId: "old",
      ok: true,
      data: { entities: Array.from({ length: 40 }, (_, index) => ({ id: `e${index}` })) },
    });
    const messages = [
      { role: "tool", content: payload, tool_call_id: "old" },
      { role: "assistant", content: "", tool_calls: [{ id: "old", type: "function", function: { name: "world_describe", arguments: "{}" } }] },
      ...Array.from({ length: 13 }, (_, index) => ({
        role: (index % 2 === 0 ? "user" : "assistant") as "user" | "assistant",
        content: `mensaje-${index}-` + "y".repeat(300),
      })),
    ];
    const compacted = compactMessages(messages as never);
    const first = compacted[0]!;
    expect(first.content).not.toBe(payload);
    expect(JSON.parse(first.content as string)).toMatchObject({ callId: "old", ok: true, compacted: true });
    expect(compacted.at(-1)?.content).toBe(messages.at(-1)?.content);
  });
});

describe("agent runner", () => {
  it("runs a complete lesson with the local mock agent", async () => {
    const { runner, runtime } = makeRunner(new MockLlmAdapter());
    const world = await runtime.create("session-1", "usr-1");

    const result = await runner.run({
      sessionId: "session-1",
      conversationId: "conv-1",
      worldId: world.id,
      goal: "Quiero aprender a regatear como Messi",
    });

    expect(result.runId).toMatch(/^run_/);
    expect(result.revision).toBeGreaterThanOrEqual(2);
    expect(result.events.map((event) => event.type)).toContain("run.started");
    expect(result.events.map((event) => event.type)).toContain("world_delta");
    expect(result.events.map((event) => event.type)).toContain("narration");
    expect(result.events.at(-1)?.type).toBe("done");
    expect(Object.values(result.world.entities).some((entity) => entity.meta?.component === "speechBubble")).toBe(true);
    expect(result.world.narration.length).toBeGreaterThanOrEqual(2);
  });

  it("visits every phase and cues animations on the lesson clock", async () => {
    const { runner, runtime } = makeRunner(new MockLlmAdapter());
    const world = await runtime.create("session-2", "usr-1");
    const result = await runner.run({
      sessionId: "session-2",
      conversationId: "conv-2",
      worldId: world.id,
      goal: "Explica el entrelazamiento cuántico",
    });

    const phases = new Set(
      result.events.flatMap((event) => (event.type === "step" ? [event.mode] : [])),
    );
    for (const phase of ["planning", "storyboard", "building", "narrating", "reviewing"]) {
      expect(phases).toContain(phase);
    }
    const times = result.world.narration.map((segment) => segment.t);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(new Set(times).size).toBe(times.length);
    const animations = Object.values(result.world.entities).flatMap(
      (entity) => entity.meta?.animations ?? [],
    );
    expect(animations.some((animation) => animation.startMs > 0)).toBe(true);
    expect(result.world.timeline.durationMs).toBeGreaterThan(0);
  });

  it("routes planning and building steps to different models", async () => {
    const seen: string[] = [];
    class SpyLlm implements LlmPort {
      readonly kind = "mock" as const;
      private calls = 0;
      async act(request: LlmRequest): Promise<LlmResponse> {
        seen.push(request.model);
        this.calls++;
        if (this.calls < 3) return { toolCalls: [], rawAssistantMessage: { role: "assistant", content: "" } };
        return {
          toolCalls: [{ id: "done", name: "step.done", args: {} }],
          rawAssistantMessage: { role: "assistant", content: "", tool_calls: [{ id: "done", type: "function", function: { name: "step.done", arguments: "{}" } }] },
        };
      }
    }
    const { runner, runtime } = makeRunner(new SpyLlm());
    const world = await runtime.create("session-1", "usr-1");
    await runner.run({ sessionId: "session-1", conversationId: "conv-1", worldId: world.id, goal: "Cuántica" });

    expect(seen[0]).toBe("planning-model");
    expect(seen[2]).toBe("building-model");
  });

  it("lets a run spend the full phase budget without hitting the step limit", async () => {
    class AlwaysDescribeLlm implements LlmPort {
      readonly kind = "mock" as const;
      private calls = 0;
      async act(): Promise<LlmResponse> {
        const id = `describe-${++this.calls}`;
        return {
          toolCalls: [{ id, name: "world.describe", args: {} }],
          rawAssistantMessage: {
            role: "assistant",
            content: "",
            tool_calls: [
              { id, type: "function", function: { name: "world.describe", arguments: "{}" } },
            ],
          },
        };
      }
    }
    const { runner, runtime } = makeRunner(new AlwaysDescribeLlm());
    const world = await runtime.create("session-budget", "usr-1");
    const result = await runner.run({
      sessionId: "session-budget",
      conversationId: "conv-budget",
      worldId: world.id,
      goal: "Presupuesto completo",
    });

    expect(
      result.events.some(
        (event) => event.type === "text" && event.delta.includes("límite de trabajo"),
      ),
    ).toBe(false);
    expect(result.events.at(-1)?.type).toBe("done");
    expect(
      new Set(result.events.flatMap((event) => (event.type === "step" ? [event.mode] : []))).size,
    ).toBe(5);
  });

  it("emits done after the step-limit warning so the client can settle", async () => {
    class LoopingLlm implements LlmPort {
      readonly kind = "mock" as const;
      private calls = 0;
      async act(): Promise<LlmResponse> {
        const id = `loop-${++this.calls}`;
        const args = { next: "planning" };
        return {
          toolCalls: [{ id, name: "step.done", args }],
          rawAssistantMessage: {
            role: "assistant",
            content: "",
            tool_calls: [
              { id, type: "function", function: { name: "step.done", arguments: JSON.stringify(args) } },
            ],
          },
        };
      }
    }
    const { runner, runtime } = makeRunner(new LoopingLlm());
    const world = await runtime.create("session-limit", "usr-1");
    const result = await runner.run({
      sessionId: "session-limit",
      conversationId: "conv-limit",
      worldId: world.id,
      goal: "Bucle infinito de fases",
    });

    expect(result.events.some((event) => event.type === "run.started")).toBe(true);
    expect(
      result.events.some(
        (event) => event.type === "text" && event.delta.includes("límite de trabajo"),
      ),
    ).toBe(true);
    expect(result.events.at(-1)).toMatchObject({ type: "done", runId: result.runId });
  });
});

describe("cancellation and event ordering", () => {
  it("cancels an in-flight LLM step immediately instead of waiting for its timeout", async () => {
    let signalled: AbortSignal | undefined;
    let started = false;
    class BlockingLlm implements LlmPort {
      readonly kind = "mock" as const;
      async act(_request: LlmRequest, signal?: AbortSignal): Promise<LlmResponse> {
        signalled = signal;
        started = true;
        return new Promise((_resolve, reject) => {
          signal?.addEventListener("abort", () => reject(new LlmAbortedError()), { once: true });
          setTimeout(() => reject(new Error("debió cancelarse antes del timeout")), 2_000);
        });
      }
    }
    const controller = new AbortController();
    const { runner, runtime } = makeRunner(new BlockingLlm());
    const world = await runtime.create("session-cancel", "usr-1");
    const startedAt = Date.now();

    const pending = runner.run({
      sessionId: "session-cancel",
      conversationId: "conv-cancel",
      worldId: world.id,
      goal: "Detener en vuelo",
      runId: "run-cancel-inflight",
      signal: controller.signal,
    });
    await vi.waitFor(() => expect(started).toBe(true), { timeout: 1_000, interval: 5 });
    controller.abort();
    const result = await pending;

    expect(signalled?.aborted).toBe(true);
    expect(Date.now() - startedAt).toBeLessThan(1_000);
    expect(result.events.at(-1)).toMatchObject({ type: "error", code: "RUN_CANCELLED" });
    expect(result.events.some((event) => event.type === "done")).toBe(false);
  });

  it("awaits every append so step/world_delta/done arrive in order", async () => {
    class SlowStream implements EventStreamPort {
      readonly kind = "memory" as const;
      readonly appended: RealtimeEvent[] = [];
      private counter = 0;
      async append(_key: string, event: RealtimeEvent): Promise<string> {
        const delay = event.type === "run.started" ? 15 : event.type === "step" ? 6 : 1;
        await new Promise((resolve) => setTimeout(resolve, delay));
        this.appended.push(event);
        return String(++this.counter);
      }
      async read(): Promise<StreamEntry[]> {
        return [];
      }
      async close(): Promise<void> {
        this.appended.length = 0;
      }
    }
    const stream = new SlowStream();
    const { runner, runtime } = makeRunner(new MockLlmAdapter(), stream);
    const world = await runtime.create("session-order", "usr-1");
    const result = await runner.run({
      sessionId: "session-order",
      conversationId: "conv-order",
      worldId: world.id,
      goal: "Orden de eventos",
    });

    expect(stream.appended.map((event) => event.type)).toEqual(result.events.map((event) => event.type));
    expect(stream.appended.some((event) => event.type === "world_delta")).toBe(true);
    expect(stream.appended.at(-1)?.type).toBe("done");
  });
});

describe("world operations", () => {
  it("commits ops to the branch created by world.branch, not to the source world", async () => {
    class BranchingTools extends ToolRegistry {
      override async execute(input: ToolCall, ctx: ToolContext): Promise<ToolResult> {
        if (input.name !== "world.branch") return super.execute(input, ctx);
        const branch = await ctx.runtime.branch(ctx.worldId, String(input.args["name"]));
        // Mimic a tool that branches and also queues an op in the same call.
        ctx.ops.push({ op: "scene.background", background: "#123456" });
        return {
          callId: input.callId,
          ok: true,
          data: { worldId: branch.id, revision: branch.revision },
          control: { kind: "branch", value: branch.id },
          revision: branch.revision,
        };
      }
    }
    class BranchThenDoneLlm implements LlmPort {
      readonly kind = "mock" as const;
      private calls = 0;
      async act(): Promise<LlmResponse> {
        this.calls++;
        return this.calls === 1
          ? asResponse("branch-1", "world.branch", { name: "exploracion" })
          : asResponse("finish-1", "step.done", { next: "done" });
      }
    }
    const { runner, runtime } = makeRunner(new BranchThenDoneLlm(), undefined, new BranchingTools());
    const world = await runtime.create("session-branch", "usr-1");
    const originalBackground = world.viewport.background;
    const result = await runner.run({
      sessionId: "session-branch",
      conversationId: "conv-branch",
      worldId: world.id,
      goal: "Rama nueva",
    });

    expect(result.worldId).not.toBe(world.id);
    expect(result.world.viewport.background).toBe("#123456");
    expect((await runtime.get(world.id))?.viewport.background).toBe(originalBackground);
    expect(result.events.find((event) => event.type === "world_delta")).toMatchObject({
      worldId: result.worldId,
    });
  });

  it("clears ctx.ops after a definitively rejected commit", async () => {
    let captured: ToolContext | undefined;
    let rejectOnce = true;
    class RejectingTools extends ToolRegistry {
      override async execute(input: ToolCall, ctx: ToolContext): Promise<ToolResult> {
        if (input.name !== "world.describe") return super.execute(input, ctx);
        ctx.ops.push({ op: "scene.background", background: "#111111" });
        return { callId: input.callId, ok: true, data: {}, revision: ctx.world.revision };
      }
      override buildDelta(ctx: ToolContext) {
        captured = ctx;
        if (rejectOnce) {
          rejectOnce = false;
          throw new Error("delta rechazado");
        }
        return super.buildDelta(ctx);
      }
    }
    class DescribeThenDoneLlm implements LlmPort {
      readonly kind = "mock" as const;
      private calls = 0;
      async act(): Promise<LlmResponse> {
        this.calls++;
        return this.calls === 1
          ? asResponse("describe-1", "world.describe", {})
          : asResponse("finish-2", "step.done", { next: "done" });
      }
    }
    const { runner, runtime } = makeRunner(new DescribeThenDoneLlm(), undefined, new RejectingTools());
    const world = await runtime.create("session-ops", "usr-1");
    const result = await runner.run({
      sessionId: "session-ops",
      conversationId: "conv-ops",
      worldId: world.id,
      goal: "Limpiar operaciones",
    });

    expect(captured?.ops).toEqual([]);
    expect(result.events.some((event) => event.type === "step" && !event.result.ok)).toBe(true);
    expect((await runtime.get(world.id))?.viewport.background).toBe(world.viewport.background);
    expect(result.events.at(-1)?.type).toBe("done");
  });

  it("clears partial ops when a tool call fails definitively", async () => {
    let captured: ToolContext | undefined;
    class PartiallyFailingTools extends ToolRegistry {
      override async execute(input: ToolCall, ctx: ToolContext): Promise<ToolResult> {
        captured = ctx;
        ctx.ops.push({ op: "scene.background", background: "#999999" });
        return {
          callId: input.callId,
          ok: false,
          error: { code: "EXECUTION_FAILED", message: "falló a mitad" },
        };
      }
    }
    class FailThenDoneLlm implements LlmPort {
      readonly kind = "mock" as const;
      private calls = 0;
      async act(): Promise<LlmResponse> {
        this.calls++;
        return this.calls === 1
          ? asResponse("fail-1", "world.describe", {})
          : asResponse("finish-3", "step.done", { next: "done" });
      }
    }
    const { runner, runtime } = makeRunner(new FailThenDoneLlm(), undefined, new PartiallyFailingTools());
    const world = await runtime.create("session-fail", "usr-1");
    const result = await runner.run({
      sessionId: "session-fail",
      conversationId: "conv-fail",
      worldId: world.id,
      goal: "Fallo parcial",
    });

    expect(captured?.ops).toEqual([]);
    expect(result.events.some((event) => event.type === "world_delta")).toBe(false);
    expect(result.events.at(-1)?.type).toBe("done");
  });
});

describe("AgentService run lifecycle", () => {
  it("rejects a second message while a run is active and aborts it on cancel", async () => {
    const cache = new InMemoryCache();
    const runtime = new WorldRuntime(cache);
    const store = new ConversationStore({
      kind: "memory",
      query: async () => [],
      ping: async () => true,
      close: async () => undefined,
    } as never);
    let received: AbortSignal | undefined;
    let calls = 0;
    const runner = {
      run: async (input: RunInput): Promise<RunResult> => {
        received = input.signal;
        calls++;
        if (calls === 1) {
          await new Promise<void>((resolve) =>
            input.signal?.addEventListener("abort", () => resolve(), { once: true }),
          );
        }
        return {
          runId: input.runId ?? "run_x",
          worldId: input.worldId,
          revision: 0,
          world: await runtime.require(input.worldId),
          events: [],
        };
      },
    } as unknown as AgentRunner;
    const service = new AgentService(cache, runtime, runner, store);
    const conversation = await service.create("session-service", "usr-1");

    const first = await service.startRun(conversation.id, "primero", "usr-1");
    await expect(service.startRun(conversation.id, "segundo", "usr-1")).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(calls).toBe(1);

    expect(await service.cancel(first.runId, "usr-1")).toBe(true);
    await vi.waitFor(() => expect(received?.aborted).toBe(true), { timeout: 1_000, interval: 5 });
    await vi.waitFor(
      async () => {
        const second = await service.startRun(conversation.id, "tercero", "usr-1");
        expect(second.runId).not.toBe(first.runId);
      },
      { timeout: 1_000, interval: 10 },
    );
  });
});

describe("context compaction and phase budget", () => {
  it("compacts at 13 messages and keeps the tool data later phases need", () => {
    const payload = JSON.stringify({
      callId: "old",
      ok: true,
      data: {
        goal: "derivadas",
        entities: Array.from({ length: 30 }, (_, index) => ({ id: `e${index}` })),
      },
    });
    const messages = [
      { role: "tool", content: payload, tool_call_id: "old" },
      ...Array.from({ length: 12 }, (_, index) => ({
        role: "user" as const,
        content: `mensaje-${index}`,
      })),
    ];

    const compacted = compactMessages(messages as never);
    expect(compacted[0]?.content).not.toBe(payload);
    const parsed = JSON.parse(compacted[0]?.content as string);
    expect(parsed).toMatchObject({ callId: "old", ok: true, compacted: true });
    expect(parsed.data.goal).toBe("derivadas");
    expect(parsed.data.entities.length).toBeLessThanOrEqual(11);
    expect(compacted.at(-1)?.content).toBe("mensaje-11");
  });

  it("does not spend a phase's tool-call budget on text-only turns", async () => {
    class TextThenDescribeLlm implements LlmPort {
      readonly kind = "mock" as const;
      private calls = 0;
      private buildingTextSeen = false;
      async act(request: LlmRequest): Promise<LlmResponse> {
        this.calls++;
        const system = (request.messages[0] as { content: string }).content;
        const phase = /FASE ACTUAL:\s*(\w+)/.exec(system)?.[1];
        if (phase === "planning") return asResponse(`done-p-${this.calls}`, "step.done", { next: "storyboard" });
        if (phase === "storyboard") return asResponse(`done-s-${this.calls}`, "step.done", { next: "building" });
        if (phase === "building" && !this.buildingTextSeen) {
          this.buildingTextSeen = true;
          return { toolCalls: [], rawAssistantMessage: { role: "assistant", content: "pienso en voz alta" } };
        }
        if (phase === "building") return asResponse(`describe-${this.calls}`, "world.describe", {});
        if (phase === "narrating") return asResponse(`done-n-${this.calls}`, "step.done", { next: "reviewing" });
        return asResponse(`done-r-${this.calls}`, "step.done", {});
      }
    }
    const { runner, runtime } = makeRunner(new TextThenDescribeLlm());
    const world = await runtime.create("session-budget-text", "usr-1");
    const result = await runner.run({
      sessionId: "session-budget-text",
      conversationId: "conv-budget-text",
      worldId: world.id,
      goal: "Presupuesto sin texto",
    });

    const building = result.events.flatMap((event) =>
      event.type === "step" && event.mode === "building" ? [event] : [],
    );
    const narratingIndex = result.events.findIndex(
      (event) => event.type === "step" && event.mode === "narrating",
    );
    expect(building).toHaveLength(10); // PHASE_BUDGET.building
    expect(narratingIndex).toBeGreaterThan(result.events.indexOf(building.at(-1)!));
    expect(result.events.at(-1)?.type).toBe("done");
  });
});
