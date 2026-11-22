import { describe, expect, it } from "vitest";
import type { ToolCall } from "@junxef/shared";
import { InMemoryCache } from "../src/infrastructure/redis/cache.adapter";
import { WorldRuntime } from "../src/modules/world/world-runtime";
import { ComponentRegistry } from "../src/modules/components/component-registry";
import { ToolRegistry } from "../src/modules/tools/tool-registry";
import type { ToolContext } from "../src/modules/tools/tool-context";

const call = (name: string, args: Record<string, unknown>): ToolCall => ({
  callId: "c1",
  name: name as ToolCall["name"],
  args: args as ToolCall["args"],
});

const setup = async () => {
  const cache = new InMemoryCache();
  const runtime = new WorldRuntime(cache);
  const components = new ComponentRegistry();
  const registry = new ToolRegistry();
  const world = await runtime.create("session-1", "usr-1");
  const ctx: ToolContext = {
    sessionId: "session-1",
    worldId: world.id,
    runId: "run-1",
    mode: "building",
    world,
    ops: [],
    runtime,
    components,
    cache,
  };
  return { cache, runtime, registry, ctx };
};

describe("tool registry", () => {
  it("scopes tools per agent mode", () => {
    const registry = new ToolRegistry();
    const building = registry.namesForMode("building");
    const reviewing = registry.namesForMode("reviewing");
    expect(building).toContain("component.create");
    expect(reviewing).not.toContain("component.create");
    expect(reviewing).toContain("world.screenshot");
  });

  it("generates OpenRouter-compatible definitions", () => {
    const definitions = new ToolRegistry().definitionsForMode("planning") as Array<{
      type: string;
      function: { name: string; parameters: Record<string, unknown> };
    }>;
    expect(definitions.length).toBeGreaterThan(3);
    expect(definitions[0]?.type).toBe("function");
    expect(definitions[0]?.function.parameters).toHaveProperty("type");
  });

  it("rejects invalid arguments with actionable errors", async () => {
    const { registry, ctx } = await setup();
    const result = await registry.execute(call("narrate.say", { text: "x".repeat(300) }), ctx);
    expect(result.ok).toBe(false);
    expect(result.error?.code).toBe("INVALID_ARGUMENTS");
    expect(result.error?.message).toContain("text");
  });

  it("accumulates component and narration operations into one delta", async () => {
    const { registry, ctx } = await setup();
    const bubble = await registry.execute(
      call("component.create", { name: "speechBubble", props: { text: "Hola", tail: "left" }, at: { x: 10, y: 20 } }),
      ctx,
    );
    const narration = await registry.execute(
      call("narrate.say", { text: "Mira el toque" }),
      ctx,
    );
    expect(bubble.ok).toBe(true);
    expect(narration.ok).toBe(true);
    expect(ctx.ops.map((op) => op.op)).toEqual(["entity.create", "narrate.add"]);

    const delta = registry.buildDelta(ctx);
    expect(delta.revision).toBe(1);
    expect(delta.ops).toHaveLength(2);
  });

  it("stores plans and memory notes", async () => {
    const { registry, ctx } = await setup();
    const plan = await registry.execute(
      call("plan.write", { goal: "Regatear", steps: [{ title: "Toque", intent: "Mostrar el toque" }] }),
      ctx,
    );
    expect(plan.data?.steps).toBe(1);

    await registry.execute(call("memory.remember", { key: "nivel", value: "principiante", scope: "learner" }), ctx);
    const recall = await registry.execute(call("memory.recall", { query: "nivel" }), ctx);
    expect(recall.data?.memories).toHaveLength(1);
  });
});
