import sanitizeHtml from "sanitize-html";
import type { Entity } from "@junxef/shared";

const ALLOWED_TAGS = [
  "svg", "g", "rect", "circle", "ellipse", "line", "polyline", "polygon",
  "path", "text", "tspan", "defs", "linearGradient", "radialGradient",
  "stop", "marker", "title", "desc",
];

const ALLOWED_ATTRIBUTES: Record<string, string[]> = {
  "*": [
    "id", "class", "transform", "fill", "stroke", "stroke-width", "stroke-linecap",
    "stroke-linejoin", "opacity", "x", "y", "x1", "y1", "x2", "y2", "cx", "cy",
    "r", "rx", "ry", "width", "height", "d", "points", "viewBox", "font-size",
    "font-family", "text-anchor", "offset", "stop-color", "marker-end", "marker-start",
  ],
};

/** Bounds for hostile `parts` trees: a model (or an attacker) can nest them deeply. */
export const MAX_ENTITY_DEPTH = 8;
export const MAX_ENTITY_NODES = 200;

/** Defense in depth: allowlist only. No script, no event handlers, no href, no foreignObject. */
export function sanitizeSvgMarkup(markup: string): string {
  return sanitizeHtml(markup, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: ALLOWED_ATTRIBUTES,
    allowedSchemes: [],
    disallowedTagsMode: "discard",
  });
}

export function safeAssetUrl(url: string): string | null {
  if (/^https:\/\//i.test(url)) return url;
  if (/^data:image\/(svg\+xml|png|jpeg|webp)/i.test(url)) return url;
  if (url.startsWith("/") && !url.startsWith("//")) return url;
  return null;
}

function sanitizeGeometry(entity: Entity): Entity {
  const geometry = entity.geometry;
  if (!geometry) return { ...entity };
  if (geometry.type === "svg") {
    return {
      ...entity,
      geometry: { type: "svg", markup: sanitizeSvgMarkup(geometry.markup) },
    };
  }
  if (geometry.type === "image") {
    return {
      ...entity,
      geometry: { type: "image", url: safeAssetUrl(geometry.url) ?? "" },
    };
  }
  return { ...entity };
}

/**
 * Sanitize an entity and every nested part before it reaches the renderer.
 * Anything beyond the depth/node budget is dropped (never kept unsanitized), so
 * a deeply nested or oversized tree cannot turn sanitization into a DoS.
 */
export function sanitizeEntity(
  entity: Entity,
  depth = 0,
  budget: { nodes: number } = { nodes: 1 },
): Entity {
  const clean = sanitizeGeometry(entity);
  const parts = entity.parts;
  if (!parts || depth >= MAX_ENTITY_DEPTH || budget.nodes >= MAX_ENTITY_NODES) {
    if (clean.parts) delete clean.parts;
    return clean;
  }

  const safeParts: Record<string, Entity> = {};
  for (const [key, part] of Object.entries(parts)) {
    if (budget.nodes >= MAX_ENTITY_NODES) break;
    budget.nodes += 1;
    safeParts[key] = sanitizeEntity(part, depth + 1, budget);
  }
  return { ...clean, parts: safeParts };
}
