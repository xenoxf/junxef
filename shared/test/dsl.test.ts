import { describe, expect, it } from "vitest";
import {
  COMPONENT_NAMES,
  ComponentNameSchema,
  DEFAULT_TRANSFORM,
  RealtimeEventSchema,
  TOOL_NAMES,
  WorldDeltaSchema,
  parseToolArgs,
} from "../src/index.js";

describe("shared DSL", () => {
  it("keeps the component catalog in sync with the component enum", () => {
    expect(COMPONENT_NAMES.sort()).toEqual([...ComponentNameSchema.options].sort());
  });

  it("exposes a complete, unique tool catalog", () => {
    expect(TOOL_NAMES.length).toBeGreaterThanOrEqual(30);
    expect(new Set(TOOL_NAMES).size).toBe(TOOL_NAMES.length);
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
