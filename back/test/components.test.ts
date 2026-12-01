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

  it("describes only the parts the registry actually builds", () => {
    const spec = registry.describe("speechBubble");
    expect(spec.parts).toEqual(["tail", "icon", "text"]);
    for (const declared of COMPONENT_CATALOG) {
      const entity = registry.instantiate(
        declared.name as ComponentName,
        asProps({ text: "hola", tail: "left", targetId: "target" }),
        { x: 0, y: 0 },
        `check_${declared.name}`,
      );
      for (const partName of declared.parts) {
        const built = entity.parts?.[partName];
        expect(built, `${declared.name}.${partName}`).toBeDefined();
        expect(built?.style.opacity ?? 1, `${declared.name}.${partName} is an invisible filler`).toBeGreaterThan(0);
      }
    }
  });

  it("builds a polyline from its points prop", () => {
    const entity = registry.instantiate(
      "polyline",
      asProps({ points: JSON.stringify([{ x: 0, y: 0 }, { x: 30, y: 40 }, { x: 60, y: 0 }]), closed: true }),
      { x: 0, y: 0 },
      "poly1",
    );
    expect(entity.geometry).toMatchObject({
      type: "polyline",
      closed: true,
      points: [{ x: 0, y: 0 }, { x: 30, y: 40 }, { x: 60, y: 0 }],
    });
  });

  it("renders legend items as swatches and captions, not raw JSON", () => {
    const items = JSON.stringify([
      { label: "electrón", tone: "accent" },
      { label: "protón", tone: "danger" },
    ]);
    const entity = registry.instantiate("legend", asProps({ items }), { x: 0, y: 0 }, "legend1");
    expect(entity.geometry?.type).toBe("rect");
    expect(Object.keys(entity.parts ?? {})).toEqual([
      "icon", "item0", "item0Label", "item1", "item1Label",
    ]);
    expect(entity.parts?.item0?.geometry).toMatchObject({ type: "rect" });
    expect(entity.parts?.item0Label?.geometry).toMatchObject({ type: "text", text: "electrón" });
    expect(JSON.stringify(entity)).not.toContain(items);
  });

  it("gives a badge a filled background and a text label", () => {
    const entity = registry.instantiate(
      "badge",
      asProps({ text: "2", tone: "accent" }),
      { x: 0, y: 0 },
      "badge1",
    );
    expect(entity.geometry?.type).toBe("ellipse");
    expect(entity.style.fill).toBeDefined();
    expect(entity.parts?.label?.geometry).toMatchObject({ type: "text", text: "2" });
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

  it("renders a standalone Lucide icon as an svg part", () => {
    const entity = registry.instantiate(
      "icon",
      asProps({ name: "lightbulb", size: 48, tone: "accent" }),
      { x: 0, y: 0 },
      "icon1",
    );
    expect(entity.parts?.glyph?.geometry?.type).toBe("svg");
    expect(entity.parts?.glyph?.geometry).toMatchObject({
      markup: expect.stringContaining("M15 14c.2-1"),
    });
    expect(entity.parts?.glyph?.transform.scaleX).toBe(2);
    expect(entity.parts?.glyph?.transform.scaleY).toBe(2);
  });

  it("uses a Lucide glyph instead of text for a badge", () => {
    const entity = registry.instantiate(
      "badge",
      asProps({ text: "2", icon: "check", tone: "accent" }),
      { x: 0, y: 0 },
      "badge2",
    );
    expect(entity.parts?.label?.geometry?.type).toBe("svg");
  });

  it("rejects an unknown icon name", () => {
    expect(() => registry.validateProps("icon", asProps({ name: "not-an-icon" }))).toThrow();
    expect(() => registry.validateProps("stepCard", asProps({ number: 1, title: "Paso", icon: "nope" }))).toThrow();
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
