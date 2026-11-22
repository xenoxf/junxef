import { describe, expect, it } from "vitest";
import { COMPONENT_CATALOG, type ComponentName, type JsonValue } from "@junxef/shared";
import { ComponentRegistry } from "../src/modules/components/component-registry";

const registry = new ComponentRegistry();

const asProps = (value: Record<string, unknown>): Record<string, JsonValue> =>
  value as Record<string, JsonValue>;

describe("component registry", () => {
  it("discovers components with token-efficient output", () => {
    const all = registry.list(undefined, "concise") as Array<{ name: string }>;
    expect(all).toHaveLength(COMPONENT_CATALOG.length);
    const found = registry.list("bubble") as Array<{ name: string }>;
    expect(found.map((item) => item.name)).toContain("speechBubble");
  });

  it("describes the parts an agent can animate", () => {
    const spec = registry.describe("speechBubble");
    expect(spec.parts).toEqual(["body", "tail", "text"]);
  });

  it("instantiates a speech bubble with animatable parts", () => {
    const entity = registry.instantiate(
      "speechBubble",
      asProps({ text: "¡Ahora!", tail: "left", tone: "accent" }),
      { x: 100, y: 200 },
      "bubble1",
    );
    expect(entity.meta?.component).toBe("speechBubble");
    expect(entity.geometry?.type).toBe("rect");
    expect(entity.parts?.tail?.geometry?.type).toBe("path");
    expect(entity.parts?.text?.geometry?.type).toBe("text");
  });

  it("builds a bound arrow from two points", () => {
    const entity = registry.instantiate(
      "arrow",
      asProps({ from: { x: 0, y: 0 }, to: { x: 120, y: 40 }, label: "giro" }),
      { x: 0, y: 0 },
      "arrow1",
    );
    expect(entity.geometry?.type).toBe("path");
    expect(entity.parts?.head?.geometry?.type).toBe("path");
    expect(entity.parts?.label?.geometry?.type).toBe("text");
  });

  it("can instantiate every catalog component", () => {
    for (const spec of COMPONENT_CATALOG) {
      const entity = registry.instantiate(
        spec.name as ComponentName,
        asProps({ text: "hola", title: "Título", w: 100, h: 60 }),
        { x: 0, y: 0 },
        `preview_${spec.name}`,
      );
      expect(entity.id).toBe(`preview_${spec.name}`);
      expect(entity.geometry).toBeDefined();
    }
  });
});
