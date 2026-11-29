import { describe, expect, it } from "vitest";
import type { ConfigService } from "@nestjs/config";
import { GOLDEN_CASES } from "../eval/golden";
import { LlmAbortedError } from "../src/domain/llm-port";
import { MockLlmAdapter } from "../src/infrastructure/llm/mock.adapter";
import { InMemoryCache } from "../src/infrastructure/redis/cache.adapter";
import { InMemoryEventStream } from "../src/infrastructure/events/memory-stream";
import { WorldRuntime } from "../src/modules/world/world-runtime";
import { ComponentRegistry } from "../src/modules/components/component-registry";
import { ToolRegistry } from "../src/modules/tools/tool-registry";
import { AgentRunner } from "../src/modules/agent/agent-runner";

const config = {
  get: (_key: string, fallback?: string) => fallback,
} as unknown as ConfigService;

const runCase = async (goal: string) => {
  const cache = new InMemoryCache();
  const runtime = new WorldRuntime(cache);
  const runner = new AgentRunner(
    new MockLlmAdapter(),
    cache,
    new InMemoryEventStream(),
    config,
    runtime,
    new ToolRegistry(),
    new ComponentRegistry(),
    { synthesize: async () => undefined } as never,
  );
  const world = await runtime.create("eval-session", "usr-1");
  return runner.run({
    sessionId: "eval-session",
    conversationId: "eval-conversation",
    worldId: world.id,
    goal,
  });
};

describe("agent eval harness (golden cases)", () => {
  for (const testCase of GOLDEN_CASES) {
    it(`${testCase.id}: completes a valid lesson`, async () => {
      const result = await runCase(testCase.goal);
      const steps = result.events.filter((event) => event.type === "step");

      expect(steps.map((event) => (event.type === "step" ? event.call.name : ""))).toEqual(
        expect.arrayContaining(testCase.expectTools),
      );
      expect(
        steps.every((event) => (event.type === "step" ? event.result.ok : false)),
      ).toBe(true);
      expect(result.world.narration.length).toBeGreaterThanOrEqual(testCase.minNarration);
      expect(Object.keys(result.world.entities).length).toBeGreaterThanOrEqual(testCase.minEntities);
      expect(result.events.at(-1)?.type).toBe("done");
    });
  }

  it("honours an abort signal before producing a deterministic response", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      new MockLlmAdapter().act({ model: "mock", messages: [], tools: [] }, controller.signal),
    ).rejects.toBeInstanceOf(LlmAbortedError);
  });
});
