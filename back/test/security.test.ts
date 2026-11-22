import { describe, expect, it } from "vitest";
import { DEFAULT_TRANSFORM, type Entity } from "@junxef/shared";
import { safeAssetUrl, sanitizeEntity, sanitizeSvgMarkup } from "../src/modules/security/svg-sanitizer";

const base: Entity = {
  id: "e1",
  kind: "shape",
  layer: "default",
  transform: { ...DEFAULT_TRANSFORM },
  style: {},
};

describe("SVG sandbox", () => {
  it("removes scripts, event handlers and dangerous elements", () => {
    const dirty = `<svg onload="alert(1)"><script>alert(2)</script><rect x="1" onclick="evil()" fill="red"/><foreignObject><b>x</b></foreignObject></svg>`;
    const clean = sanitizeSvgMarkup(dirty);
    expect(clean).not.toContain("<script");
    expect(clean).not.toContain("onload");
    expect(clean).not.toContain("onclick");
    expect(clean).not.toContain("foreignObject");
    expect(clean).toContain("<rect");
  });

  it("allows only safe asset URL schemes", () => {
    expect(safeAssetUrl("https://example.com/a.svg")).toBe("https://example.com/a.svg");
    expect(safeAssetUrl("data:image/png;base64,AAA")).toContain("data:image/png");
    expect(safeAssetUrl("/assets/a.svg")).toBe("/assets/a.svg");
    expect(safeAssetUrl("javascript:alert(1)")).toBeNull();
    expect(safeAssetUrl("//evil.com/a.svg")).toBeNull();
  });

  it("sanitizes entity geometry before it reaches the world", () => {
    const entity: Entity = {
      ...base,
      geometry: { type: "svg", markup: '<svg><script>bad()</script><circle r="4"/></svg>' },
    };
    const clean = sanitizeEntity(entity);
    expect(clean.geometry?.type).toBe("svg");
    if (clean.geometry?.type === "svg") {
      expect(clean.geometry.markup).not.toContain("script");
    }
  });
});
