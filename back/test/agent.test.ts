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
  it("caps the number of tools sent on each building turn", () => {
    const definitions = new ToolRegistry().definitionsForMode("building");
    expect(definitions.length).toBeLessThanOrEqual(20);
  });

  it("compacts only old tool payloads", () => {
    const messages: Array<{ role: "user" | "assistant"; content: string }> = [
      { role: "user", content: "x".repeat(500) },
      ...Array.from({ length: 12 }, (_, index) => ({
        role: (index % 2 === 0 ? "assistant" : "user") as "assistant" | "user",
        content: `mensaje-${index}-` + "y".repeat(300),
      })),
    ];
    const compacted = compactMessages(messages as never);
    expect(compacted[0]?.content.length).toBe(180);
    expect(compacted.at(-1)?.content.length).toBeGreaterThan(180);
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
});
