import type { ComponentSpec } from "./components.js";

/**
 * The reusable component catalog. The agent discovers these through
 * `component.list` / `component.describe` and instantiates them with
 * `component.create`. Props are validated with the component's schema.
 *
 * `parts` lists only named entities the registry actually builds, so the agent
 * can animate them with `entity.animate(part)`. Components with generated rows
 * (legend, wavefront, fieldGrid) expose those rows through `world.describe`.
 */
export const COMPONENT_CATALOG: readonly ComponentSpec[] = [
  {
    name: "rect",
    title: "Rectangle",
    description: "Basic rounded rectangle. Use for cards, fields, blocks.",
    parts: [],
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
    parts: [],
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
    parts: [],
    props: {
      from: { type: "vec2", description: "Start point", required: true },
      to: { type: "vec2", description: "End point", required: true },
    },
    example: 'component.create({ name: "line", at: {x:0,y:0}, props: { from: {x:0,y:0}, to: {x:100,y:50} } })',
  },
  {
    name: "polyline",
    title: "Polyline",
    description: "Connected series of segments, optionally closed. points is a JSON array of {x,y} points.",
    parts: [],
    props: {
      points: { type: "string", description: 'JSON array of {x,y} points, e.g. the string [{"x":0,"y":0}]', required: true },
      closed: { type: "boolean", description: "Close the shape" },
    },
    example: 'component.create({ name: "polyline", at: {x:0,y:0}, props: { points: "[{\\"x\\":0,\\"y\\":0},{\\"x\\":50,\\"y\\":40}]" } })',
  },
  {
    name: "path",
    title: "SVG Path",
    description: "Arbitrary SVG path for custom silhouettes.",
    parts: [],
    props: { d: { type: "string", description: "SVG path data", required: true } },
    example: 'component.create({ name: "path", at: {x:0,y:0}, props: { d: "M0 0 L100 50 L0 100 Z" } })',
  },
  {
    name: "arrow",
    title: "Arrow",
    description: "Directional arrow. Bind it to entities so it follows them.",
    parts: ["head", "label"],
    props: {
      from: { type: "vec2", description: "Start point", required: true },
      to: { type: "vec2", description: "End point", required: true },
      label: { type: "string", description: "Optional caption" },
      tone: { type: "tone", description: "Semantic color token" },
    },
    example: 'component.create({ name: "arrow", at: {x:0,y:0}, props: { from: {x:0,y:0}, to: {x:120,y:0}, label: "giro" } })',
  },
  {
    name: "text",
    title: "Text",
    description: "Standalone text label.",
    parts: [],
    props: {
      text: { type: "string", description: "Content", required: true },
      fontSize: { type: "number", description: "Font size" },
      tone: { type: "tone", description: "Semantic color token" },
    },
    example: 'component.create({ name: "text", at: {x:0,y:0}, props: { text: "Cámara lenta", fontSize: 24 } })',
  },
  {
    name: "image",
    title: "Image",
    description: "Raster or vector image asset.",
    parts: [],
    props: { url: { type: "string", description: "Asset URL", required: true } },
    example: 'component.create({ name: "image", at: {x:0,y:0}, props: { url: "/assets/field.svg" } })',
  },
  {
    name: "group",
    title: "Group",
    description: "Container that moves its children together. ids is a JSON array of entity ids to reparent.",
    parts: [],
    props: { ids: { type: "string", description: 'JSON array of child entity ids, e.g. the string ["a","b"]', required: true } },
    example: 'component.create({ name: "group", at: {x:0,y:0}, props: { ids: "[\\"a\\",\\"b\\"]" } })',
  },
  {
    name: "particle",
    title: "Particle field",
    description: "Many small moving points. Prefer the Pixi renderer for large counts.",
    parts: [],
    props: {
      count: { type: "number", description: "Number of particles", required: true },
      spread: { type: "number", description: "Spread radius" },
    },
    example: 'component.create({ name: "particle", at: {x:0,y:0}, props: { count: 200, spread: 80 } })',
  },
  {
    name: "speechBubble",
    title: "Speech bubble",
    description: "Comic-style bubble with a tail that can be bound to a speaker. Use it for dialogue or a character's inner thought.",
    parts: ["tail", "text"],
    props: {
      text: { type: "string", description: "Message", required: true },
      tail: { type: "enum", description: "Tail direction", values: ["left", "right", "top", "bottom"], required: true },
      tone: { type: "tone", description: "Semantic color token" },
    },
    example: 'component.create({ name: "speechBubble", at: {x:0,y:0}, props: { text: "¡Ahora!", tail: "left" } })',
  },
  {
    name: "calloutLabel",
    title: "Callout label",
    description: "Label whose leader line points at targetId. at is the top-left corner of the label; the line ends at the target's centre.",
    parts: ["line", "text"],
    props: {
      text: { type: "string", description: "Label text", required: true },
      targetId: { type: "string", description: "Entity to point at" },
      tone: { type: "tone", description: "Semantic color token" },
    },
    example: 'component.create({ name: "calloutLabel", at: {x:120,y:80}, props: { text: "empeine", targetId: "pie" } })',
  },
  {
    name: "dimensionLine",
    title: "Dimension line",
    description: "Measured distance with end ticks and a value.",
    parts: ["tickStart", "tickEnd", "label"],
    props: {
      from: { type: "vec2", description: "Start", required: true },
      to: { type: "vec2", description: "End", required: true },
      label: { type: "string", description: "Measurement text" },
    },
    example: 'component.create({ name: "dimensionLine", at: {x:0,y:0}, props: { from: {x:0,y:0}, to: {x:0,y:120}, label: "2 m" } })',
  },
  {
    name: "vectorArrow",
    title: "Vector arrow",
    description: "Force or velocity vector with magnitude label.",
    parts: ["head", "label"],
    props: {
      from: { type: "vec2", description: "Origin", required: true },
      to: { type: "vec2", description: "Tip", required: true },
      label: { type: "string", description: "Vector name" },
    },
    example: 'component.create({ name: "vectorArrow", at: {x:0,y:0}, props: { from: {x:0,y:0}, to: {x:80,y:0}, label: "F" } })',
  },
  {
    name: "badge",
    title: "Badge",
    description: "Small numbered or icon marker: a filled disc with its text on top.",
    parts: ["label"],
    props: {
      text: { type: "string", description: "Badge content", required: true },
      tone: { type: "tone", description: "Semantic color token" },
    },
    example: 'component.create({ name: "badge", at: {x:0,y:0}, props: { text: "1", tone: "accent" } })',
  },
  {
    name: "stepCard",
    title: "Step card",
    description: "Card with a number, title and short explanation.",
    parts: ["badge", "title", "text"],
    props: {
      number: { type: "number", description: "Step number", required: true },
      title: { type: "string", description: "Step title", required: true },
      text: { type: "string", description: "Explanation" },
    },
    example: 'component.create({ name: "stepCard", at: {x:0,y:0}, props: { number: 1, title: "El toque", text: "Rozar el balón" } })',
  },
  {
    name: "equationCard",
    title: "Equation card",
    description: "Panel for formulas and mathematical notation.",
    parts: ["equation", "caption"],
    props: {
      equation: { type: "string", description: "Formula", required: true },
      caption: { type: "string", description: "Short explanation" },
    },
    example: 'component.create({ name: "equationCard", at: {x:0,y:0}, props: { equation: "$x^2 + 2x + 1$", caption: "Cuadrado perfecto" } })',
  },
  {
    name: "functionPlot",
    title: "Function plot",
    description: "Axes and a sampled curve produced by math.plot. Animatable curve part.",
    parts: ["curve", "xAxis", "yAxis", "label"],
    props: {
      d: { type: "string", description: "SVG path data of the sampled curve", required: true },
      width: { type: "number", description: "Plot width", required: true },
      height: { type: "number", description: "Plot height", required: true },
      expression: { type: "string", description: "Formula shown as caption" },
    },
    example: 'component.create({ name: "functionPlot", at: {x:0,y:0}, props: { d: "M 0 0 L 100 50", width: 480, height: 300, expression: "sin(x)" } })',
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
    example: 'component.create({ name: "comparisonSplit", at: {x:0,y:0}, props: { left: "Así no", right: "Así sí" } })',
  },
  {
    name: "orbitRing",
    title: "Orbit ring",
    description: "Elliptical orbit with an optional particle traveling along it.",
    parts: ["particle"],
    props: {
      rx: { type: "number", description: "Horizontal radius", required: true },
      ry: { type: "number", description: "Vertical radius", required: true },
    },
    example: 'component.create({ name: "orbitRing", at: {x:0,y:0}, props: { rx: 120, ry: 50 } })',
  },
  {
    name: "wavefront",
    title: "Wavefront",
    description: "Propagating wave lines for light, sound or probability waves. Rows are named front0, front1, ...",
    parts: [],
    props: {
      count: { type: "number", description: "Number of fronts", required: true },
      spacing: { type: "number", description: "Distance between fronts" },
    },
    example: 'component.create({ name: "wavefront", at: {x:0,y:0}, props: { count: 5, spacing: 24 } })',
  },
  {
    name: "fieldGrid",
    title: "Field grid",
    description: "Grid of arrows representing a vector or force field. Cells are named cell_col_row.",
    parts: [],
    props: {
      cols: { type: "number", description: "Columns", required: true },
      rows: { type: "number", description: "Rows", required: true },
    },
    example: 'component.create({ name: "fieldGrid", at: {x:0,y:0}, props: { cols: 8, rows: 6 } })',
  },
  {
    name: "highlightFrame",
    title: "Highlight frame",
    description: "Pulsing frame that highlights targetId. It is sized from the target's bounds; place at at the target centre.",
    parts: [],
    props: {
      targetId: { type: "string", description: "Entity to highlight", required: true },
      tone: { type: "tone", description: "Semantic color token" },
    },
    example: 'component.create({ name: "highlightFrame", at: {x:0,y:0}, props: { targetId: "balon", tone: "accent" } })',
  },
  {
    name: "legend",
    title: "Legend",
    description: "Key for colors and symbols. items is a JSON array of {label,tone}; each entry becomes a swatch (itemN) and a caption (itemNLabel).",
    parts: [],
    props: {
      items: { type: "string", description: 'JSON array of {label,tone}, e.g. the string [{"label":"electrón","tone":"accent"}]', required: true },
    },
    example: 'component.create({ name: "legend", at: {x:0,y:0}, props: { items: "[{\\"label\\":\\"electrón\\",\\"tone\\":\\"accent\\"}]" } })',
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
    example: 'component.create({ name: "titleCard", at: {x:0,y:0}, props: { title: "El regate", subtitle: "Cámara lenta" } })',
  },
  {
    name: "progressTrack",
    title: "Progress track",
    description: "Shows how many steps of the lesson are complete.",
    parts: ["fill", "label"],
    props: {
      current: { type: "number", description: "Current step", required: true },
      total: { type: "number", description: "Total steps", required: true },
    },
    example: 'component.create({ name: "progressTrack", at: {x:0,y:0}, props: { current: 2, total: 5 } })',
  },
  {
    name: "flowConnector",
    title: "Flow connector",
    description: "Curved connector for flowcharts and process diagrams.",
    parts: ["head", "label"],
    props: {
      from: { type: "vec2", description: "Start", required: true },
      to: { type: "vec2", description: "End", required: true },
    },
    example: 'component.create({ name: "flowConnector", at: {x:0,y:0}, props: { from: {x:0,y:0}, to: {x:100,y:60} } })',
  },
];

export const COMPONENT_NAMES = COMPONENT_CATALOG.map((component) => component.name);
