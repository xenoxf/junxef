import { z } from "zod";

import { Vec2Schema } from "./geometry.js";

// ============= ELEMENTOS BASE (YA EXISTIAN,ahora con más opciones) =============
export const VisualElementSchema = z.discriminatedUnion("type", [
  // Elementos atómicos pre-diseñados
  z.object({
    type: z.literal("atomic-nucleus"),
    element: z.string(),
    radius: z.number().positive().default(40),
    fill: z.string().default("#1e293b"),
  }),
  z.object({
    type: z.literal("atomic-orbit"),
    element: z.string(),
    radius: z.number().positive().default(60),
    stroke: z.string().default("#3b82f6"),
    strokeWidth: z.number().positive().default(2),
  }),
  z.object({
    type: z.literal("planetary-model"),
    nucleusRadius: z.number().positive().default(40),
    orbitRadius: z.number().positive().default(80),
    electrons: z.number().int().positive().default(2),
    electronRadius: z.number().positive().default(8),
  }),

  // ============= NUEVOS 30 ELEMENTOS DE DISEÑO CANVA/WIX =============

  // Líneas y conectores
  z.object({
    type: z.literal("straight-line"),
    start: Vec2Schema,
    end: Vec2Schema,
    color: z.string().default("#3b82f6"),
    strokeWidth: z.number().positive().default(2),
    dashStyle: z.enum(["solid", "dashed", "dotted"]).default("solid"),
  }),
  z.object({
    type: z.literal("curved-line"),
    points: z.array(Vec2Schema).min(3),
    color: z.string().default("#3b82f6"),
    strokeWidth: z.number().positive().default(2),
    tension: z.number().default(0.5),
  }),
  z.object({
    type: z.literal("arrow-connector"),
    from: Vec2Schema,
    to: Vec2Schema,
    label: z.string().optional(),
    color: z.string().default("#3b82f6"),
    strokeWidth: z.number().positive().default(2),
    arrowhead: z.number().positive().default(8),
  }),
  z.object({
    type: z.literal("orthogonal-line"),
    start: Vec2Schema,
    end: Vec2Schema,
    color: z.string().default("#3b82f6"),
    strokeWidth: z.number().positive().default(2),
  }),
  z.object({
    type: z.literal("curved-arrow"),
    from: Vec2Schema,
    to: Vec2Schema,
    label: z.string().optional(),
    color: z.string().default("#3b82f6"),
    strokeWidth: z.number().positive().default(2),
    arrowhead: z.number().positive().default(10),
  }),

  // Formas geométricas básicas
  z.object({
    type: z.literal("circle"),
    center: Vec2Schema,
    radius: z.number().positive().default(30),
    fill: z.string().default("#3b82f6"),
    stroke: z.string().default("transparent"),
    strokeWidth: z.number().positive().default(2),
  }),
  z.object({
    type: z.literal("rounded-rectangle"),
    center: Vec2Schema,
    width: z.number().positive().default(100),
    height: z.number().positive().default(50),
    radius: z.number().positive().default(8),
    fill: z.string().default("#ffffff"),
    stroke: z.string().default("#3b82f6"),
    strokeWidth: z.number().positive().default(2),
  }),
  z.object({
    type: z.literal("arrow"),
    from: Vec2Schema,
    to: Vec2Schema,
    headSize: z.number().positive().default(10),
    color: z.string().default("#3b82f6"),
    strokeWidth: z.number().positive().default(2),
  }),
  z.object({
    type: z.literal("diamond"),
    center: Vec2Schema,
    width: z.number().positive().default(60),
    height: z.number().positive().default(60),
    fill: z.string().default("#3b82f6"),
    stroke: z.string().default("transparent"),
    strokeWidth: z.number().positive().default(2),
  }),
  z.object({
    type: z.literal("hexagon"),
    center: Vec2Schema,
    radius: z.number().positive().default(40),
    fill: z.string().default("#3b82f6"),
    stroke: z.string().default("transparent"),
    strokeWidth: z.number().positive().default(2),
  }),

  // Elementos educativos
  z.object({
    type: z.literal("formula-display"),
    expression: z.string().min(1).max(200),
    position: Vec2Schema,
    fontSize: z.number().positive().default(24),
    color: z.string().default("#1e293b"),
  }),
  z.object({
    type: z.literal("formula-inline"),
    expression: z.string().min(1).max(100),
    inline: z.boolean().default(true),
    color: z.string().default("#1e293b"),
  }),
  z.object({
    type: z.literal("equation"),
    left: z.string().min(1).max(50),
    right: z.string().min(1).max(50),
    operator: z.enum(["=", "≠", "<", ">", "≤", "≥"]).default("="),
  }),
  z.object({
    type: z.literal("function-plot"),
    expression: z.string().min(1).max(100),
    domain: z.tuple([z.number().finite(), z.number().finite()]).default([-10, 10]),
    range: z.tuple([z.number().finite(), z.number().finite()]).default([-10, 10]),
    lineColor: z.string().default("#3b82f6"),
    lineWidth: z.number().positive().default(2),
    fillArea: z.boolean().default(false),
  }),
  z.object({
    type: z.literal("function-sine"),
    amplitude: z.number().positive().default(1),
    frequency: z.number().positive().default(1),
    phase: z.number().default(0),
    verticalShift: z.number().default(0),
    lineColor: z.string().default("#3b82f6"),
  }),
  z.object({
    type: z.literal("function-parabola"),
    vertex: Vec2Schema,
    focus: Vec2Schema,
    directrix: Vec2Schema,
    lineColor: z.string().default("#3b82f6"),
  }),

  // Iconos educativos
  z.object({
    type: z.literal("icon-atom"),
    style: z.enum(["simple", "detailed", "planetary"]).default("detailed"),
    size: z.number().positive().default(48),
    color: z.string().default("#3b82f6"),
  }),
  z.object({
    type: z.literal("icon-molecule"),
    typeName: z.enum(["water", "co2", "oxygen", "hydrogenPeroxide"]).default("water"),
    size: z.number().positive().default(48),
    color: z.string().default("#3b82f6"),
  }),
  z.object({
    type: z.literal("icon-microscope"),
    style: z.enum(["compound", "simple", "electron"]).default("compound"),
    size: z.number().positive().default(48),
    color: z.string().default("#3b82f6"),
  }),
  z.object({
    type: z.literal("icon-flask"),
    content: z.enum(["liquid", "powder", "gas"]).default("liquid"),
    color: z.string().default("#3b82f6"),
    liquidLevel: z.number().min(0).max(1).default(0.8),
  }),
  z.object({
    type: z.literal("icon-battery"),
    charge: z.number().min(0).max(100).default(100),
    style: z.enum(["simple", "detailed"]).default("detailed"),
    size: z.number().positive().default(48),
    color: z.string().default("#3b82f6"),
  }),
  z.object({
    type: z.literal("icon-globe"),
    showGrid: z.boolean().default(false),
    showLines: z.boolean().default(true),
    size: z.number().positive().default(48),
    color: z.string().default("#3b82f6"),
  }),
  z.object({
    type: z.literal("icon-camera"),
    lensType: z.enum(["simple", "macro", "telephoto"]).default("simple"),
    aperture: z.number().positive().default(2.8),
    size: z.number().positive().default(48),
    color: z.string().default("#3b82f6"),
  }),
  z.object({
    type: z.literal("icon-calculator"),
    theme: z.enum(["basic", "scientific", "programming"]).default("basic"),
    displayValue: z.string().default("0"),
    size: z.number().positive().default(48),
    color: z.string().default("#3b82f6"),
  }),

  // Diagramas y flujo
  z.object({
    type: z.literal("flowchart-start"),
    label: z.string().min(1).max(50),
    background: z.string().default("#3b82f6"),
    textColor: z.string().default("#ffffff"),
  }),
  z.object({
    type: z.literal("flowchart-process"),
    label: z.string().min(1).max(50),
    background: z.string().default("#1e293b"),
    textColor: z.string().default("#ffffff"),
  }),
  z.object({
    type: z.literal("flowchart-decision"),
    label: z.string().min(1).max(50),
    background: z.string().default("#f59e0b"),
    textColor: z.string().default("#1e293b"),
    yesColor: z.string().default("#3b82f6"),
    noColor: z.string().default("#ef4444"),
  }),
  z.object({
    type: z.literal("flowchart-terminator"),
    label: z.string().min(1).max(50),
    background: z.string().default("#ef4444"),
    textColor: z.string().default("#ffffff"),
  }),
  z.object({
    type: z.literal("flowchart-arrow"),
    from: Vec2Schema,
    to: Vec2Schema,
    label: z.string().optional(),
    arrowhead: z.enum(["standard", "open", "closed"]).default("standard"),
  }),
  z.object({
    type: z.literal("mind-map-node"),
    label: z.string().min(1).max(50),
    radius: z.number().positive().default(40),
    color: z.string().default("#3b82f6"),
    connectionColor: z.string().default("#64748b"),
  }),
  z.object({
    type: z.literal("mind-map-connection"),
    from: Vec2Schema,
    to: Vec2Schema,
    color: z.string().default("#64748b"),
    strokeWidth: z.number().positive().default(1),
  }),

  // Gráficos y datos
  z.object({
    type: z.literal("bar-chart"),
    data: z.array(z.object({ label: z.string(), value: z.number() })).min(1).max(20),
    barColor: z.string().default("#3b82f6"),
    backgroundColor: z.string().default("#f8f9fa"),
  }),
  z.object({
    type: z.literal("pie-chart"),
    data: z.array(z.object({ label: z.string(), value: z.number() })).min(1).max(12),
    colors: z.array(z.string()).default(["#3b82f6", "#f59e0b", "#ef4444", "#10b981", "#6366f1"]),
  }),
  z.object({
    type: z.literal("scatter-plot"),
    data: z.array(z.object({ x: z.number(), y: z.number() })).min(1).max(100),
    pointColor: z.string().default("#3b82f6"),
    pointSize: z.number().positive().default(8),
    showGrid: z.boolean().default(true),
  }),
  z.object({
    type: z.literal("table"),
    headers: z.array(z.string()).min(1).max(10),
    rows: z.array(z.array(z.string())).min(1).max(20),
    headersColor: z.string().default("#3b82f6"),
    alternateRowColor: z.string().default("#f8f9fa"),
    fontSize: z.number().positive().default(14),
  }),

  // Componentes UI
  z.object({
    type: z.literal("button"),
    label: z.string().min(1).max(30),
    primary: z.boolean().default(true),
    size: z.enum(["small", "medium", "large"]).default("medium"),
    color: z.string().default("#3b82f6"),
    textColor: z.string().default("#ffffff"),
  }),
  z.object({
    type: z.literal("input-field"),
    placeholder: z.string().min(1).max(50),
    value: z.string().default(""),
    disabled: z.boolean().default(false),
    width: z.number().positive().default(200),
    color: z.string().default("#3b82f6"),
  }),
  z.object({
    type: z.literal("toggle-switch"),
    label: z.string().min(1).max(30),
    on: z.boolean().default(false),
    trackColor: z.string().default("#3b82f6"),
    thumbColor: z.string().default("#ffffff"),
  }),
  z.object({
    type: z.literal("progress-bar"),
    progress: z.number().min(0).max(100).default(50),
    width: z.number().positive().default(200),
    height: z.number().positive().default(8),
    backgroundColor: z.string().default("#f8f9fa"),
    progressColor: z.string().default("#3b82f6"),
  }),

  // Elementos de conexión y agrupación
  z.object({
    type: z.literal("group-start"),
    label: z.string().min(1).max(30),
    color: z.string().default("#3b82f6"),
    strokeWidth: z.number().positive().default(2),
  }),
  z.object({
    type: z.literal("group-end"),
    label: z.string().min(1).max(30),
    color: z.string().default("#3b82f6"),
    strokeWidth: z.number().positive().default(2),
  }),
  z.object({
    type: z.literal("connector-dot"),
    position: Vec2Schema,
    size: z.number().positive().default(8),
    color: z.string().default("#3b82f6"),
    label: z.string().optional(),
  }),
  z.object({
    type: z.literal("connector-arrowhead"),
    position: Vec2Schema,
    size: z.number().positive().default(8),
    color: z.string().default("#3b82f6"),
  }),
  z.object({
    type: z.literal("collision-detection"),
    objects: z.array(z.object({ id: z.string(), bounds: z.any() })).min(2).max(10),
    mode: z.enum(["static", "dynamic"]).default("static"),
  }),
]);

export type VisualElement = z.infer<typeof VisualElementSchema>;

export const VisualStyleTokens = {
  primary: "#3b82f6",
  secondary: "#1e293b",
  success: "#10b981",
  warning: "#f59e0b",
  error: "#ef4444",
  background: "#f8f9fa",
  card: "#ffffff",
  textPrimary: "#1e293b",
  textSecondary: "#64748b",
  spacingSmall: 8,
  spacingMedium: 16,
  spacingLarge: 24,
  fontSizeSm: 12,
  fontSizeMd: 16,
  fontSizeLg: 20,
  fontSizeXl: 24,
} as const;

export type VisualStyleToken = keyof typeof VisualStyleTokens;

export interface VisualElementSpec {
  elementType: string;
  config?: Record<string, unknown>;
  position?: { x: number; y: number };
  /** Para elementos que conectan con otros */
  connections?: {
    from: VisualElementSpec;
    to: VisualElementSpec;
    type: "line" | "arrow" | "orthogonal";
    label?: string;
  }[];
}
