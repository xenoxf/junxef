import { describe, expect, it } from "vitest";
import {
  COMPONENT_CATALOG,
  COMPONENT_NAMES,
  ComponentNameSchema,
  DEFAULT_TRANSFORM,
  LUCIDE_ICON_NAMES,
  LUCIDE_LICENSE,
  LUCIDE_SOURCE,
  RealtimeEventSchema,
  TOOL_NAMES,
  WorldDeltaSchema,
  isLucideIconName,
  lucideIconPath,
  parseToolArgs,
} from "../src/index.js";

describe("shared DSL", () => {
  it("keeps the component catalog in sync with the component enum", () => {
    expect(COMPONENT_NAMES.sort()).toEqual([...ComponentNameSchema.options].sort());
  });

  it("ships the curated Lucide icon set with source metadata", () => {
    expect(LUCIDE_ICON_NAMES.length).toBeGreaterThan(80);
    expect(new Set(LUCIDE_ICON_NAMES).size).toBe(LUCIDE_ICON_NAMES.length);
    expect(LUCIDE_SOURCE).toBe("https://lucide.dev");
    expect(LUCIDE_LICENSE).toBe("ISC");
    for (const name of LUCIDE_ICON_NAMES) {
      expect(lucideIconPath(name), name).toMatch(/^[Mm]/);
      expect(isLucideIconName(name), name).toBe(true);
    }
    expect(isLucideIconName("not-an-icon")).toBe(false);
  });

  it("exposes a complete, unique tool catalog without the automatic commit stub", () => {
    expect(TOOL_NAMES).toHaveLength(37);
    expect(new Set(TOOL_NAMES).size).toBe(TOOL_NAMES.length);
    expect(TOOL_NAMES).not.toContain("world.commit");
    expect(TOOL_NAMES).toContain("world.branch");
    expect(TOOL_NAMES).toContain("world.rewind");
  });

  it("keeps every canonical catalog example valid for component.create", () => {
    const exampleArgs = (example: string): Record<string, unknown> => {
      const start = example.indexOf("{");
      const end = example.lastIndexOf("}");
      const literal = example
        .slice(start, end + 1)
        .replace(/([{,]\s*)([A-Za-z_$][\w$]*)\s*:/g, '$1"$2":');
      return JSON.parse(literal) as Record<string, unknown>;
    };

    expect(COMPONENT_CATALOG).toHaveLength(28);
    for (const spec of COMPONENT_CATALOG) {
      const args = exampleArgs(spec.example);
      const parsed = parseToolArgs("component.create", args);
      expect(parsed.success, `${spec.name}: ${parsed.success ? "" : parsed.error.message}`).toBe(true);
      expect(args, `${spec.name} example needs at`).toHaveProperty("at");
      const props = (args.props ?? {}) as Record<string, unknown>;
      for (const [key, definition] of Object.entries(spec.props)) {
        if (definition.required) expect(props, `${spec.name}.${key}`).toHaveProperty(key);
      }
    }
  });

  it("accepts a valid world delta", () => {
    const delta = {
      type: "world_delta",
      worldId: "w1",
      revision: 1,
      source: "agent",
      ops: [
        {
          op: "entity.create",
          entity: {
            id: "e1",
            kind: "shape",
            layer: "default",
            transform: DEFAULT_TRANSFORM,
            style: { tone: "accent" },
          },
        },
      ],
    };
    expect(WorldDeltaSchema.safeParse(delta).success).toBe(true);
  });

  it("rejects invalid revisions and unknown ops", () => {
    const base = { type: "world_delta", worldId: "w1", revision: -1, source: "agent" };
    expect(WorldDeltaSchema.safeParse({ ...base, ops: [{ op: "entity.delete", id: "e1" }] }).success).toBe(false);
    expect(WorldDeltaSchema.safeParse({ ...base, revision: 1, ops: [{ op: "magic.hack" }] }).success).toBe(false);
  });

  it("validates tool arguments strictly", () => {
    expect(parseToolArgs("narrate.say", { text: "Hola" }).success).toBe(true);
    expect(parseToolArgs("narrate.say", { text: "x".repeat(300) }).success).toBe(false);
    expect(parseToolArgs("component.create", { name: "speechBubble", props: {}, at: { x: 0, y: 0 }, bogus: true }).success).toBe(false);
  });

  it("discriminates realtime events", () => {
    expect(RealtimeEventSchema.parse({ type: "done", runId: "r1", revision: 3 }).type).toBe("done");
    expect(RealtimeEventSchema.safeParse({ type: "unknown" }).success).toBe(false);
  });
});
