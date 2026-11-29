import { describe, expect, it, vi } from "vitest";
import { TOOL_NAMES, type ToolCall } from "@junxef/shared";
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
  it("gives every working phase the tools needed to inspect and repair the scene", () => {
    const registry = new ToolRegistry();
    const building = registry.namesForMode("building");
    const reviewing = registry.namesForMode("reviewing");
    for (const name of ["component.create", "entity.group", "layer.create", "entity.animate", "annotate.measure"]) {
      expect(building).toContain(name);
      expect(reviewing).toContain(name);
    }
    expect(reviewing).toContain("world.screenshot");
    expect(reviewing).toContain("world.branch");
    expect(reviewing).toContain("world.rewind");
    expect(building).toContain("world.rewind");
    expect(registry.namesForMode("planning")).not.toContain("component.create");
  });

  it("makes every declared tool reachable in at least one mode", () => {
    const registry = new ToolRegistry();
    const available = new Set(
      (["planning", "storyboard", "building", "narrating", "reviewing"] as const).flatMap((mode) =>
        registry.namesForMode(mode),
      ),
    );
    expect(TOOL_NAMES.filter((name) => !available.has(name))).toEqual([]);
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

  it("places sequential narration after the previous cue, including pending ones", async () => {
    const { registry, ctx } = await setup();
    const first = await registry.execute(call("narrate.say", { text: "Primero explico esto" }), ctx);
    const second = await registry.execute(call("narrate.say", { text: "Ahora continúo" }), ctx);
    const adds = ctx.ops.filter((op) => op.op === "narrate.add");
    expect(first.ok && second.ok).toBe(true);
    expect(adds).toHaveLength(2);
    expect(adds[0]?.op === "narrate.add" && adds[0].segment.t).toBe(0);
    expect(adds[1]?.op === "narrate.add" && adds[1].segment.t).toBeGreaterThan(0);
  });

  it("preserves the terminal endpoint when binding components", async () => {
    const { registry, ctx } = await setup();
    const first = await registry.execute(
      call("component.create", { id: "a", name: "ellipse", props: { rx: 20, ry: 20, tone: "accent" }, at: { x: 0, y: 0 } }),
      ctx,
    );
    const second = await registry.execute(
      call("component.create", { id: "b", name: "ellipse", props: { rx: 20, ry: 20, tone: "accent" }, at: { x: 100, y: 0 } }),
      ctx,
    );
    const bind = await registry.execute(
      call("component.bind", { fromId: "a", toId: "b", terminal: "end" }),
      ctx,
    );
    expect(first.ok && second.ok && bind.ok).toBe(true);
    const binding = ctx.ops.find((op) => op.op === "component.bind");
    expect(binding?.op === "component.bind" && binding.binding.terminal).toBe("end");
  });

  it("stores plans and memory notes", async () => {
    const { registry, ctx } = await setup();
    ctx.mode = "planning";
    const plan = await registry.execute(
      call("plan.write", { goal: "Regatear", steps: [{ title: "Toque", intent: "Mostrar el toque" }] }),
      ctx,
    );
    expect((plan.data as { steps?: number } | undefined)?.steps).toBe(1);

    await registry.execute(call("memory.remember", { key: "nivel", value: "principiante", scope: "learner" }), ctx);
    const recall = await registry.execute(call("memory.recall", { query: "nivel" }), ctx);
    expect((recall.data as { memories?: unknown[] } | undefined)?.memories).toHaveLength(1);
  });

  it("filters recalled memories by scope", async () => {
    const { cache, registry, ctx } = await setup();
    ctx.mode = "planning";
    for (const [key, value, scope] of [
      ["nivel", "principiante", "learner"],
      ["nivel", "sesión actual", "session"],
      ["clave", "mundo", "world"],
    ] as const) {
      const saved = await registry.execute(call("memory.remember", { key, value, scope }), ctx);
      expect(saved.ok).toBe(true);
    }
    expect(await cache.get("memory:learner:session-1:nivel")).toBe("principiante");

    const learner = await registry.execute(call("memory.recall", { scope: "learner" }), ctx);
    expect((learner.data as { memories?: unknown[] } | undefined)?.memories).toEqual([
      { key: "nivel", scope: "learner", value: "principiante" },
    ]);

    const byQuery = await registry.execute(
      call("memory.recall", { query: "nivel", scope: "session" }),
      ctx,
    );
    expect((byQuery.data as { memories?: unknown[] } | undefined)?.memories).toEqual([
      { key: "nivel", scope: "session", value: "sesión actual" },
    ]);

    const all = await registry.execute(call("memory.recall", {}), ctx);
    expect((all.data as { memories?: unknown[] } | undefined)?.memories).toHaveLength(3);
  });

  it("rejects parameters that would be silently discarded", async () => {
    const { registry, ctx } = await setup();
    for (const [name, args] of [
      ["narrate.say", { text: "Hola", tone: "accent" }],
      ["world.screenshot", { width: 800 }],
      ["entity.style", { id: "a", part: "body", tone: "accent" }],
      ["annotate.highlight", { id: "a", part: "body" }],
      ["world.commit", { note: "ya" }],
    ] as const) {
      const result = await registry.execute(call(name, args), ctx);
      expect(result.ok, `${name} should reject discarded args`).toBe(false);
    }
  });

  it("sizes target-bound components from the target and reparents group children", async () => {
    const { registry, ctx } = await setup();
    const ball = await registry.execute(
      call("component.create", {
        id: "balon",
        name: "ellipse",
        props: { rx: 40, ry: 20 },
        at: { x: 200, y: 150 },
      }),
      ctx,
    );
    const frame = await registry.execute(
      call("component.create", {
        id: "marco",
        name: "highlightFrame",
        props: { targetId: "balon" },
        at: { x: 200, y: 150 },
      }),
      ctx,
    );
    const label = await registry.execute(
      call("component.create", {
        id: "etiqueta",
        name: "calloutLabel",
        props: { text: "balón", targetId: "balon" },
        at: { x: 100, y: 100 },
      }),
      ctx,
    );
    const group = await registry.execute(
      call("component.create", {
        name: "group",
        props: { ids: JSON.stringify(["balon", "marco"]) },
        at: { x: 0, y: 0 },
      }),
      ctx,
    );
    expect(ball.ok && frame.ok && label.ok && group.ok).toBe(true);

    const created = ctx.ops.flatMap((op) => (op.op === "entity.create" ? [op.entity] : []));
    const frameEntity = created.find((entity) => entity.id === "marco");
    expect(frameEntity?.geometry).toMatchObject({ type: "rect", w: 96, h: 56 });
    const labelEntity = created.find((entity) => entity.id === "etiqueta");
    expect(labelEntity?.parts?.line?.geometry).toMatchObject({
      type: "path",
      d: expect.stringContaining("L 100 50"),
    });
    expect(ctx.ops.filter((op) => op.op === "entity.reparent")).toHaveLength(2);
  });
});

describe("poderes de investigación y matemáticas", () => {
  it("math.plot crea un functionPlot con curva, ejes y etiquetas de ticks", async () => {
    const { registry, ctx } = await setup();
    const result = await registry.execute(
      call("math.plot", { expression: "sin(x)", domain: [0, 6.283], at: { x: 0, y: 0 } }),
      ctx,
    );
    expect(result.ok).toBe(true);
    const created = ctx.ops.filter((op) => op.op === "entity.create");
    expect(created.length).toBeGreaterThan(10);
    const plot = created.find((op) => op.op === "entity.create" && op.entity.meta?.component === "functionPlot");
    expect(plot).toBeDefined();
    expect((result.data as { points?: number } | undefined)?.points).toBeGreaterThan(20);
  });

  it("web.search devuelve resultados con URL citables", async () => {
    process.env.SEARXNG_URL = "http://127.0.0.1:8888";
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        results: [{ title: "Fuente", url: "https://example.org/doc", content: "dato verificable", engine: "bing" }],
      }),
    });
    vi.stubGlobal("fetch", fetchSpy);
    const { registry, ctx } = await setup();
    const result = await registry.execute(call("web.search", { query: "dato actual" }), ctx);
    expect(result.ok).toBe(true);
    expect((result.data as { results?: unknown[] } | undefined)?.results).toHaveLength(1);
    vi.unstubAllGlobals();
  });
});

describe("renderer y fondo", () => {
  it("scene.renderer y scene.background generan ops válidas", async () => {
    const { registry, ctx } = await setup();
    const renderer = await registry.execute(call("scene.renderer", { renderer: "pixi" }), ctx);
    const background = await registry.execute(call("scene.background", { background: "#101827" }), ctx);
    expect(renderer.ok && background.ok).toBe(true);
    expect(ctx.ops).toEqual([
      { op: "scene.renderer", renderer: "pixi" },
      { op: "scene.background", background: "#101827" },
    ]);
  });
});
