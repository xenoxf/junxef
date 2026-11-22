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

export function sanitizeEntity(entity: Entity): Entity {
  const geometry = entity.geometry;
  if (!geometry) return entity;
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
  return entity;
}
