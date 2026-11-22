import { Injectable, NotFoundException } from "@nestjs/common";
import {
  COMPONENT_CATALOG,
  COMPONENT_NAMES,
  DEFAULT_TRANSFORM,
  DESIGN_TOKENS,
  DesignToneSchema,
  type ComponentName,
  type ComponentSpec,
  type DesignTone,
  type Entity,
  type Geometry,
  type JsonValue,
  type VisualStyle,
} from "@junxef/shared";

type Props = Record<string, JsonValue>;

const num = (props: Props, key: string, fallback: number): number => {
  const value = props[key];
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
};
const str = (props: Props, key: string, fallback = ""): string => {
  const value = props[key];
  return typeof value === "string" ? value : fallback;
};
const bool = (props: Props, key: string, fallback = false): boolean => {
  const value = props[key];
  return typeof value === "boolean" ? value : fallback;
};
const toneOf = (props: Props): DesignTone => {
  const parsed = DesignToneSchema.safeParse(props["tone"]);
  return parsed.success ? parsed.data : "primary";
};
const vec = (props: Props, key: string, x: number, y: number): { x: number; y: number } => {
  const value = props[key];
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const v = value as Record<string, JsonValue>;
    return {
      x: typeof v.x === "number" ? v.x : x,
      y: typeof v.y === "number" ? v.y : y,
    };
  }
  return { x, y };
};

function part(
  parentId: string,
  name: string,
  geometry: Geometry,
  style: VisualStyle,
  x = 0,
  y = 0,
): Entity {
  return {
    id: `${parentId}.${name}`,
    kind: geometry.type === "text" ? "text" : geometry.type === "particle" ? "particle" : "shape",
    parentId,
    layer: "parts",
    transform: { ...DEFAULT_TRANSFORM, x, y, anchorX: 0, anchorY: 0 },
    style,
    geometry,
    meta: { role: name },
  };
}

interface BuiltShape {
  geometry: Geometry;
  style: VisualStyle;
  parts?: Record<string, Entity>;
}

function build(name: ComponentName, props: Props, id: string): BuiltShape {
  const tone = toneOf(props);
  const toneStyle: VisualStyle = { fill: DESIGN_TOKENS[tone].soft, stroke: DESIGN_TOKENS[tone].color, strokeWidth: 2 };
  const textStyle: VisualStyle = { fill: DESIGN_TOKENS[tone].color };
  const w = num(props, "w", 160);
  const h = num(props, "h", 60);

  switch (name) {
    case "speechBubble": {
      const text = str(props, "text", "…");
      const width = Math.min(260, Math.max(120, text.length * 9 + 32));
      const direction = str(props, "tail", "left");
      const tailPoints =
        direction === "left"
          ? `M 0 ${h - 4} L -22 ${h + 18} L 18 ${h - 2} Z`
          : direction === "right"
            ? `M ${width} ${h - 4} L ${width + 22} ${h + 18} L ${width - 18} ${h - 2} Z`
            : `M ${width / 2 - 12} ${h} L ${width / 2} ${h + 22} L ${width / 2 + 12} ${h} Z`;
      return {
        geometry: { type: "rect", w: width, h, radius: 16 },
        style: toneStyle,
        parts: {
          tail: part(id, "tail", { type: "path", d: tailPoints }, { fill: DESIGN_TOKENS[tone].soft }),
          text: part(id, "text", { type: "text", text, fontSize: 18, align: "center" }, textStyle, 16, h / 3),
        },
      };
    }
    case "arrow":
    case "vectorArrow":
    case "flowConnector": {
      const from = vec(props, "from", 0, 0);
      const to = vec(props, "to", 100, 0);
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const angle = Math.atan2(dy, dx);
      const size = 12;
      const head = `M ${to.x} ${to.y} L ${to.x - size * Math.cos(angle - 0.5)} ${to.y - size * Math.sin(angle - 0.5)} L ${to.x - size * Math.cos(angle + 0.5)} ${to.y - size * Math.sin(angle + 0.5)} Z`;
      const d =
        name === "flowConnector"
          ? `M ${from.x} ${from.y} Q ${(from.x + to.x) / 2} ${from.y - 60} ${to.x} ${to.y}`
          : `M ${from.x} ${from.y} L ${to.x} ${to.y}`;
      const label = str(props, "label");
      const parts: Record<string, Entity> = {
        head: part(id, "head", { type: "path", d: head }, { fill: DESIGN_TOKENS[tone].color }),
      };
      if (label) {
        parts.label = part(
          id,
          "label",
          { type: "text", text: label, fontSize: 14 },
          textStyle,
          (from.x + to.x) / 2,
          (from.y + to.y) / 2 - 18,
        );
      }
      return { geometry: { type: "path", d }, style: { stroke: DESIGN_TOKENS[tone].color, strokeWidth: 3 }, parts };
    }
    case "calloutLabel": {
      const text = str(props, "text", "…");
      const labelW = Math.min(220, Math.max(80, text.length * 8 + 20));
      return {
        geometry: { type: "rect", w: labelW, h: 36, radius: 8 },
        style: toneStyle,
        parts: {
          line: part(id, "line", { type: "path", d: `M ${labelW / 2} 36 L ${labelW / 2 + 30} 76` }, { stroke: DESIGN_TOKENS[tone].color, strokeWidth: 2 }),
          text: part(id, "text", { type: "text", text, fontSize: 16 }, textStyle, 10, 10),
        },
      };
    }
    case "stepCard": {
      const title = str(props, "title", "Paso");
      const body = str(props, "text");
      return {
        geometry: { type: "rect", w: 260, h: 90, radius: 12 },
        style: toneStyle,
        parts: {
          badge: part(id, "badge", { type: "ellipse", rx: 16, ry: 16 }, { fill: DESIGN_TOKENS[tone].color }, 14, 14),
          title: part(id, "title", { type: "text", text: `${num(props, "number", 1)}. ${title}`, fontSize: 18 }, textStyle, 42, 14),
          text: part(id, "text", { type: "text", text: body, fontSize: 14 }, { fill: "#e2e8f0" }, 42, 46),
        },
      };
    }
    case "equationCard": {
      return {
        geometry: { type: "rect", w: 340, h: 84, radius: 10 },
        style: toneStyle,
        parts: {
          equation: part(id, "equation", { type: "text", text: str(props, "equation", "…"), fontSize: 22 }, textStyle, 18, 16),
          caption: part(id, "caption", { type: "text", text: str(props, "caption"), fontSize: 13 }, { fill: "#cbd5e1" }, 18, 54),
        },
      };
    }
    case "comparisonSplit": {
      const gap = 16;
      const panelW = Math.max(120, (w - gap) / 2);
      return {
        geometry: { type: "rect", w, h, radius: 10 },
        style: { fill: "#0f172a", stroke: "#334155", strokeWidth: 2 },
        parts: {
          left: part(id, "left", { type: "rect", w: panelW, h: h - 20, radius: 8 }, { fill: "#1e293b" }, 10, 10),
          right: part(id, "right", { type: "rect", w: panelW, h: h - 20, radius: 8 }, { fill: "#1e293b" }, panelW + gap, 10),
          leftLabel: part(id, "leftLabel", { type: "text", text: str(props, "left", "A"), fontSize: 16 }, textStyle, 22, 18),
          rightLabel: part(id, "rightLabel", { type: "text", text: str(props, "right", "B"), fontSize: 16 }, textStyle, panelW + gap + 12, 18),
          divider: part(id, "divider", { type: "line", from: { x: w / 2, y: 0 }, to: { x: w / 2, y: h } }, { stroke: "#64748b", strokeWidth: 2 }),
        },
      };
    }
    case "orbitRing": {
      const rx = num(props, "rx", 120);
      const ry = num(props, "ry", 50);
      return {
        geometry: { type: "ellipse", rx, ry },
        style: { stroke: DESIGN_TOKENS[tone].color, strokeWidth: 3 },
        parts: { particle: part(id, "particle", { type: "ellipse", rx: 8, ry: 8 }, { fill: DESIGN_TOKENS[tone].color }, rx, 0) },
      };
    }
    case "progressTrack": {
      const current = num(props, "current", 0);
      const total = Math.max(1, num(props, "total", 1));
      return {
        geometry: { type: "rect", w: 240, h: 14, radius: 7 },
        style: { fill: "#1e293b" },
        parts: {
          fill: part(id, "fill", { type: "rect", w: Math.max(4, (240 * current) / total), h: 14, radius: 7 }, { fill: DESIGN_TOKENS[tone].color }),
          label: part(id, "label", { type: "text", text: `${current}/${total}`, fontSize: 12 }, textStyle, 250, -2),
        },
      };
    }
    case "highlightFrame": {
      return {
        geometry: { type: "rect", w: 120, h: 80, radius: 8 },
        style: { stroke: DESIGN_TOKENS[tone].color, strokeWidth: 4, glow: 12 },
      };
    }
    case "dimensionLine": {
      const from = vec(props, "from", 0, 0);
      const to = vec(props, "to", 0, 100);
      const label = str(props, "label");
      const parts: Record<string, Entity> = {
        tickStart: part(id, "tickStart", { type: "line", from: { x: from.x - 6, y: from.y }, to: { x: from.x + 6, y: from.y } }, { stroke: DESIGN_TOKENS[tone].color, strokeWidth: 2 }),
        tickEnd: part(id, "tickEnd", { type: "line", from: { x: to.x - 6, y: to.y }, to: { x: to.x + 6, y: to.y } }, { stroke: DESIGN_TOKENS[tone].color, strokeWidth: 2 }),
      };
      if (label) parts.label = part(id, "label", { type: "text", text: label, fontSize: 13 }, textStyle, (from.x + to.x) / 2 + 8, (from.y + to.y) / 2);
      return { geometry: { type: "line", from, to }, style: { stroke: DESIGN_TOKENS[tone].color, strokeWidth: 2 }, parts };
    }
    case "titleCard": {
      return {
        geometry: { type: "rect", w: 480, h: 90, radius: 12 },
        style: { fill: "#0f172a" },
        parts: {
          title: part(id, "title", { type: "text", text: str(props, "title", "Lección"), fontSize: 30 }, textStyle, 20, 12),
          subtitle: part(id, "subtitle", { type: "text", text: str(props, "subtitle"), fontSize: 16 }, { fill: "#cbd5e1" }, 20, 56),
        },
      };
    }
    case "wavefront": {
      const count = Math.max(1, Math.min(12, num(props, "count", 4)));
      const spacing = num(props, "spacing", 24);
      const parts: Record<string, Entity> = {};
      for (let i = 0; i < count; i++) {
        parts[`front${i}`] = part(
          id,
          `front${i}`,
          { type: "path", d: `M ${i * spacing} 0 Q ${i * spacing + 30} 40 ${i * spacing} 80` },
          { stroke: DESIGN_TOKENS[tone].color, strokeWidth: 2, opacity: 1 - i / (count + 1) },
        );
      }
      return { geometry: { type: "rect", w: count * spacing + 40, h: 80 }, style: {}, parts };
    }
    case "fieldGrid": {
      const cols = Math.max(1, Math.min(12, num(props, "cols", 6)));
      const rows = Math.max(1, Math.min(12, num(props, "rows", 4)));
      const parts: Record<string, Entity> = {};
      for (let c = 0; c < cols; c++) {
        for (let r = 0; r < rows; r++) {
          parts[`cell_${c}_${r}`] = part(
            id,
            `cell_${c}_${r}`,
            { type: "path", d: `M ${c * 40} ${r * 40} l 18 0 m -5 -5 l 5 5 l -5 5` },
            { stroke: DESIGN_TOKENS[tone].color, strokeWidth: 1.5 },
          );
        }
      }
      return { geometry: { type: "rect", w: cols * 40, h: rows * 40 }, style: {}, parts };
    }
    case "ellipse":
      return { geometry: { type: "ellipse", rx: num(props, "rx", w / 2), ry: num(props, "ry", h / 2) }, style: toneStyle };
    case "line":
    case "polyline":
    case "path": {
      const d = str(props, "d");
      const from = vec(props, "from", 0, 0);
      const to = vec(props, "to", 100, 0);
      const geometry: Geometry = d
        ? { type: "path", d }
        : { type: "path", d: `M ${from.x} ${from.y} L ${to.x} ${to.y}` };
      return { geometry, style: { stroke: DESIGN_TOKENS[tone].color, strokeWidth: 2 } };
    }
    case "text":
    case "badge":
    case "legend": {
      const content = str(props, "text") || str(props, "items") || str(props, "left");
      return { geometry: { type: "text", text: content || str(props, "title"), fontSize: num(props, "fontSize", 18) }, style: textStyle };
    }
    case "image":
      return { geometry: { type: "image", url: str(props, "url") }, style: {} };
    case "particle":
      return { geometry: { type: "particle", count: num(props, "count", 100), spread: num(props, "spread", 40) }, style: { fill: DESIGN_TOKENS[tone].color } };
    case "group":
      return { geometry: { type: "rect", w: 1, h: 1 }, style: {} };
    default:
      return { geometry: { type: "rect", w, h, radius: 8 }, style: toneStyle };
  }
}

@Injectable()
export class ComponentRegistry {
  list(query?: string, format: "concise" | "detailed" = "concise"): unknown[] {
    const needle = query?.toLowerCase().trim();
    const matches: (typeof COMPONENT_CATALOG)[number][] = needle
      ? COMPONENT_CATALOG.filter(
          (spec) =>
            spec.name.toLowerCase().includes(needle) ||
            spec.title.toLowerCase().includes(needle) ||
            spec.description.toLowerCase().includes(needle),
        )
      : [...COMPONENT_CATALOG];
    return format === "concise"
      ? matches.map((spec) => ({ name: spec.name, title: spec.title, parts: spec.parts }))
      : matches;
  }

  describe(name: ComponentName): ComponentSpec {
    const spec = COMPONENT_CATALOG.find((item) => item.name === name);
    if (!spec) throw new NotFoundException(`Unknown component ${name}`);
    return spec;
  }

  instantiate(
    name: ComponentName,
    props: Props,
    at: { x: number; y: number },
    id: string,
    overrides?: { parentId?: string; layer?: string; note?: string },
  ): Entity {
    if (!COMPONENT_NAMES.includes(name)) throw new NotFoundException(`Unknown component ${name}`);
    const built = build(name, props, id);
    const spec = this.describe(name);
    const parts: Record<string, Entity> = { ...(built.parts ?? {}) };
    for (const partName of spec.parts) {
      if (!parts[partName]) {
        parts[partName] = part(id, partName, { type: "rect", w: 1, h: 1 }, { opacity: 0 });
      }
    }
    return {
      id,
      kind: built.geometry.type === "text" ? "text" : built.geometry.type === "particle" ? "particle" : "shape",
      parentId: overrides?.parentId,
      layer: overrides?.layer ?? "default",
      transform: { ...DEFAULT_TRANSFORM, x: at.x, y: at.y, anchorX: 0, anchorY: 0 },
      style: built.style,
      geometry: built.geometry,
      parts,
      meta: {
        component: name,
        label: str(props, "label") || undefined,
        agentNote: overrides?.note,
      },
    };
  }
}
