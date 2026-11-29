import { describe, expect, it } from "vitest";
import { DEFAULT_TRANSFORM, type Entity } from "@junxef/shared";
import {
  MAX_ENTITY_DEPTH,
  MAX_ENTITY_NODES,
  safeAssetUrl,
  sanitizeEntity,
  sanitizeSvgMarkup,
} from "../src/modules/security/svg-sanitizer";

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

  it("sanitizes parts recursively, including nested SVG markup and image URLs", () => {
    const entity: Entity = {
      ...base,
      parts: {
        child: {
          ...base,
          id: "child",
          geometry: {
            type: "svg",
            markup: '<svg onload="alert(1)"><rect onclick="evil()" fill="red"/></svg>',
          },
          parts: {
            grandchild: {
              ...base,
              id: "grandchild",
              geometry: { type: "image", url: "javascript:alert(2)" },
            },
          },
        },
      },
    };

    const clean = sanitizeEntity(entity);
    const serialized = JSON.stringify(clean);
    expect(serialized).not.toContain("onload");
    expect(serialized).not.toContain("onclick");
    expect(serialized).not.toContain("javascript:");
    expect(clean.parts?.child?.geometry?.type).toBe("svg");
    if (clean.parts?.child?.geometry?.type === "svg") {
      expect(clean.parts.child.geometry.markup).toContain("<rect");
    }
    if (clean.parts?.child?.parts?.grandchild?.geometry?.type === "image") {
      expect(clean.parts.child.parts.grandchild.geometry.url).toBe("");
    } else {
      throw new Error("grandchild image geometry was lost");
    }
    // The caller's entity is untouched: sanitization never mutates its input.
    expect(JSON.stringify(entity)).toContain("onload");
  });

  it("bounds the depth and number of sanitized parts to avoid DoS", () => {
    const root: Entity = { ...base, id: "n0" };
    let cursor = root;
    for (let i = 1; i <= MAX_ENTITY_DEPTH + 3; i++) {
      const child: Entity = { ...base, id: `n${i}` };
      cursor.parts = { child };
      cursor = child;
    }

    let node = sanitizeEntity(root);
    for (let i = 1; i < MAX_ENTITY_DEPTH; i++) {
      expect(node.parts?.child).toBeDefined();
      node = node.parts!.child!;
    }
    expect(node.parts?.child).toBeDefined();
    expect(node.parts!.child!.parts).toBeUndefined();

    const wide: Entity = {
      ...base,
      parts: Object.fromEntries(
        Array.from({ length: MAX_ENTITY_NODES + 20 }, (_, index) => [
          `p${index}`,
          { ...base, id: `p${index}` },
        ]),
      ),
    };
    expect(Object.keys(sanitizeEntity(wide).parts ?? {})).toHaveLength(MAX_ENTITY_NODES - 1);
  });
});
