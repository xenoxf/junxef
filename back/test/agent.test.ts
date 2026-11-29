import { describe, expect, it } from "vitest";
import type { ConfigService } from "@nestjs/config";
import { MockLlmAdapter } from "../src/infrastructure/llm/mock.adapter";
import type { LlmPort, LlmRequest, LlmResponse } from "../src/domain/llm-port";
import { InMemoryCache } from "../src/infrastructure/redis/cache.adapter";
import { InMemoryEventStream } from "../src/infrastructure/events/memory-stream";
import { WorldRuntime } from "../src/modules/world/world-runtime";
import { ComponentRegistry } from "../src/modules/components/component-registry";
import { ToolRegistry } from "../src/modules/tools/tool-registry";
import { AgentRunner, compactMessages } from "../src/modules/agent/agent-runner";

const config = {
  get: (key: string, fallback?: string) =>
    key === "openRouter.planningModel" ? "planning-model" : key === "openRouter.buildingModel" ? "building-model" : fallback,
} as unknown as ConfigService;

const makeRunner = (llm: LlmPort) => {
  const cache = new InMemoryCache();
  const runtime = new WorldRuntime(cache);
  const components = new ComponentRegistry();
  const tools = new ToolRegistry();
  const narration = { synthesize: async () => undefined } as never;
  return {
    runner: new AgentRunner(llm, cache, new InMemoryEventStream(), config, runtime, tools, components, narration),
    runtime,
    cache,
  };
};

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
