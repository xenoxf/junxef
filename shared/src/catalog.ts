import type { ComponentSpec } from "./components.js";

/**
 * The reusable component catalog. The agent discovers these through
 * `component.list` / `component.describe` and instantiates them with
 * `component.create`. Props are validated with the component's schema.
 */
export const COMPONENT_CATALOG: readonly ComponentSpec[] = [
  {
    name: "rect",
    title: "Rectangle",
    description: "Basic rounded rectangle. Use for cards, fields, blocks.",
    parts: ["body"],
    props: {
      w: { type: "number", description: "Width", required: true },
      h: { type: "number", description: "Height", required: true },
      radius: { type: "number", description: "Corner radius" },
    },
    example: 'component.create({ name: "rect", at: {x:0,y:0}, props: { w: 200, h: 80, radius: 12 } })',
  },
  {
    name: "ellipse",
    title: "Ellipse",
    description: "Circle or ellipse. Use for particles, nuclei, nodes.",
    parts: ["body"],
    props: {
      rx: { type: "number", description: "Horizontal radius", required: true },
      ry: { type: "number", description: "Vertical radius", required: true },
    },
    example: 'component.create({ name: "ellipse", at: {x:0,y:0}, props: { rx: 30, ry: 30 } })',
  },
  {
    name: "line",
    title: "Line",
    description: "Straight segment between two points.",
    parts: ["body"],
    props: {
      from: { type: "vec2", description: "Start point", required: true },
      to: { type: "vec2", description: "End point", required: true },
    },
    example: 'component.create({ name: "line", props: { from: {x:0,y:0}, to: {x:100,y:50} } })',
  },
  {
    name: "polyline",
    title: "Polyline",
    description: "Connected series of segments, optionally closed.",
    parts: ["body"],
    props: {
      points: { type: "string", description: "JSON array of {x,y} points", required: true },
      closed: { type: "boolean", description: "Close the shape" },
    },
    example: 'component.create({ name: "polyline", props: { points: "[{\\"x\\":0,\\"y\\":0},{\\"x\\":50,\\"y\\":40}]" } })',
  },
  {
    name: "path",
    title: "SVG Path",
    description: "Arbitrary SVG path for custom silhouettes.",
    parts: ["body"],
    props: { d: { type: "string", description: "SVG path data", required: true } },
    example: 'component.create({ name: "path", props: { d: "M0 0 L100 50 L0 100 Z" } })',
  },
  {
    name: "arrow",
    title: "Arrow",
    description: "Directional arrow. Bind it to entities so it follows them.",
    parts: ["shaft", "head", "label"],
    props: {
      from: { type: "vec2", description: "Start point", required: true },
      to: { type: "vec2", description: "End point", required: true },
      label: { type: "string", description: "Optional caption" },
      tone: { type: "tone", description: "Semantic color token" },
    },
    example: 'component.create({ name: "arrow", props: { from: {x:0,y:0}, to: {x:120,y:0}, label: "giro" } })',
  },
  {
    name: "text",
    title: "Text",
    description: "Standalone text label.",
    parts: ["body"],
    props: {
      text: { type: "string", description: "Content", required: true },
      fontSize: { type: "number", description: "Font size" },
      tone: { type: "tone", description: "Semantic color token" },
    },
    example: 'component.create({ name: "text", props: { text: "Cámara lenta", fontSize: 24 } })',
  },
  {
    name: "image",
    title: "Image",
    description: "Raster or vector image asset.",
    parts: ["body"],
    props: { url: { type: "string", description: "Asset URL", required: true } },
    example: 'component.create({ name: "image", props: { url: "/assets/field.svg" } })',
  },
  {
    name: "group",
    title: "Group",
    description: "Container that moves its children together.",
    parts: ["body"],
    props: { ids: { type: "string", description: "JSON array of child entity ids", required: true } },
    example: 'entity.group({ ids: ["a", "b"], name: "jugate" })',
  },
  {
    name: "particle",
    title: "Particle field",
    description: "Many small moving points. Prefer the Pixi renderer for large counts.",
    parts: ["body"],
    props: {
      count: { type: "number", description: "Number of particles", required: true },
      spread: { type: "number", description: "Spread radius" },
    },
    example: 'component.create({ name: "particle", props: { count: 200, spread: 80 } })',
  },
  {
    name: "speechBubble",
    title: "Speech bubble",
    description: "Comic-style bubble with a tail that can be bound to a speaker. Use it for dialogue or a character's inner thought.",
    parts: ["body", "tail", "text"],
    props: {
      text: { type: "string", description: "Message", required: true },
      tail: { type: "enum", description: "Tail direction", values: ["left", "right", "top", "bottom"], required: true },
      tone: { type: "tone", description: "Semantic color token" },
    },
    example: 'component.create({ name: "speechBubble", props: { text: "¡Ahora!", tail: "left" } })',
  },
  {
    name: "calloutLabel",
    title: "Callout label",
    description: "Label with a leader line pointing at a detail.",
    parts: ["box", "line", "text"],
    props: {
      text: { type: "string", description: "Label text", required: true },
      targetId: { type: "string", description: "Entity to point at" },
      tone: { type: "tone", description: "Semantic color token" },
    },
    example: 'component.create({ name: "calloutLabel", props: { text: "empeine", targetId: "pie" } })',
  },
  {
    name: "dimensionLine",
    title: "Dimension line",
    description: "Measured distance with end ticks and a value.",
    parts: ["line", "tickStart", "tickEnd", "label"],
    props: {
      from: { type: "vec2", description: "Start", required: true },
      to: { type: "vec2", description: "End", required: true },
      label: { type: "string", description: "Measurement text" },
    },
    example: 'component.create({ name: "dimensionLine", props: { from: {x:0,y:0}, to: {x:0,y:120}, label: "2 m" } })',
  },
  {
    name: "vectorArrow",
    title: "Vector arrow",
    description: "Force or velocity vector with magnitude label.",
    parts: ["shaft", "head", "label"],
    props: {
      from: { type: "vec2", description: "Origin", required: true },
      to: { type: "vec2", description: "Tip", required: true },
      label: { type: "string", description: "Vector name" },
    },
    example: 'component.create({ name: "vectorArrow", props: { from: {x:0,y:0}, to: {x:80,y:0}, label: "F" } })',
  },
  {
    name: "badge",
    title: "Badge",
    description: "Small numbered or icon marker for steps.",
    parts: ["body", "label"],
    props: {
      text: { type: "string", description: "Badge content", required: true },
      tone: { type: "tone", description: "Semantic color token" },
    },
    example: 'component.create({ name: "badge", props: { text: "1", tone: "accent" } })',
  },
  {
    name: "stepCard",
    title: "Step card",
    description: "Card with a number, title and short explanation.",
    parts: ["body", "badge", "title", "text"],
    props: {
      number: { type: "number", description: "Step number", required: true },
      title: { type: "string", description: "Step title", required: true },
      text: { type: "string", description: "Explanation" },
    },
    example: 'component.create({ name: "stepCard", props: { number: 1, title: "El toque", text: "Rozar el balón" } })',
  },
  {
    name: "equationCard",
    title: "Equation card",
    description: "Panel for formulas and mathematical notation.",
    parts: ["body", "equation", "caption"],
    props: {
      equation: { type: "string", description: "Formula", required: true },
      caption: { type: "string", description: "Short explanation" },
    },
    example: 'component.create({ name: "equationCard", props: { equation: "|ψ⟩ = α|0⟩ + β|1⟩" } })',
  },
  {
    name: "comparisonSplit",
    title: "Comparison split",
    description: "Two panels side by side for 'this vs that' teaching.",
    parts: ["left", "right", "divider", "leftLabel", "rightLabel"],
    props: {
      left: { type: "string", description: "Left label", required: true },
      right: { type: "string", description: "Right label", required: true },
    },
    example: 'component.create({ name: "comparisonSplit", props: { left: "Así no", right: "Así sí" } })',
  },
  {
    name: "orbitRing",
    title: "Orbit ring",
    description: "Elliptical orbit with an optional particle traveling along it.",
    parts: ["ring", "particle"],
    props: {
      rx: { type: "number", description: "Horizontal radius", required: true },
      ry: { type: "number", description: "Vertical radius", required: true },
    },
    example: 'component.create({ name: "orbitRing", props: { rx: 120, ry: 50 } })',
  },
  {
    name: "wavefront",
    title: "Wavefront",
    description: "Propagating wave lines for light, sound or probability waves.",
    parts: ["body"],
    props: {
      count: { type: "number", description: "Number of fronts", required: true },
      spacing: { type: "number", description: "Distance between fronts" },
    },
    example: 'component.create({ name: "wavefront", props: { count: 5, spacing: 24 } })',
  },
  {
    name: "fieldGrid",
    title: "Field grid",
    description: "Grid of arrows representing a vector or force field.",
    parts: ["body"],
    props: {
      cols: { type: "number", description: "Columns", required: true },
      rows: { type: "number", description: "Rows", required: true },
    },
    example: 'component.create({ name: "fieldGrid", props: { cols: 8, rows: 6 } })',
  },
  {
    name: "highlightFrame",
    title: "Highlight frame",
    description: "Pulsing frame that draws attention to an entity.",
    parts: ["body"],
    props: {
      targetId: { type: "string", description: "Entity to highlight", required: true },
      tone: { type: "tone", description: "Semantic color token" },
    },
    example: 'component.create({ name: "highlightFrame", props: { targetId: "balon", tone: "accent" } })',
  },
  {
    name: "legend",
    title: "Legend",
    description: "Key for colors and symbols used in the scene.",
    parts: ["body", "items"],
    props: {
      items: { type: "string", description: "JSON array of {label,tone}", required: true },
    },
    example: 'component.create({ name: "legend", props: { items: "[{\\"label\\":\\"electrón\\",\\"tone\\":\\"accent\\"}]" } })',
  },
  {
    name: "titleCard",
    title: "Title card",
    description: "Large heading and optional subtitle for a lesson or step.",
    parts: ["title", "subtitle"],
    props: {
      title: { type: "string", description: "Heading", required: true },
      subtitle: { type: "string", description: "Subheading" },
    },
    example: 'component.create({ name: "titleCard", props: { title: "El regate", subtitle: "Cámara lenta" } })',
  },
  {
    name: "progressTrack",
    title: "Progress track",
    description: "Shows how many steps of the lesson are complete.",
    parts: ["track", "fill", "label"],
    props: {
      current: { type: "number", description: "Current step", required: true },
      total: { type: "number", description: "Total steps", required: true },
    },
    example: 'component.create({ name: "progressTrack", props: { current: 2, total: 5 } })',
  },
  {
    name: "flowConnector",
    title: "Flow connector",
    description: "Curved connector for flowcharts and process diagrams.",
    parts: ["body", "head"],
    props: {
      from: { type: "vec2", description: "Start", required: true },
      to: { type: "vec2", description: "End", required: true },
    },
    example: 'component.create({ name: "flowConnector", props: { from: {x:0,y:0}, to: {x:100,y:60} } })',
  },
];

export const COMPONENT_NAMES = COMPONENT_CATALOG.map((component) => component.name);
