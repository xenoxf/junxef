import { z } from "zod";
import { APP_THEME, DESIGN_TOKENS } from "./components.js";

export const VisualElementSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("atomic-nucleus"), element: z.string(), radius: z.number().positive().default(40), fill: z.string().default(APP_THEME.ink) }),
  z.object({ type: z.literal("atomic-orbit"), element: z.string(), radius: z.number().positive().default(60), stroke: z.string().default(DESIGN_TOKENS.primary.color), strokeWidth: z.number().positive().default(2) }),
  z.object({ type: z.literal("planetary-model"), nucleusRadius: z.number().positive().default(40), orbitRadius: z.number().positive().default(80), electrons: z.number().int().positive().default(2), electronRadius: z.number().positive().default(8) }),
  z.object({ type: z.literal("straight-line"), start: z.tuple([z.number(), z.number()]), end: z.tuple([z.number(), z.number()]), color: z.string().default(DESIGN_TOKENS.primary.color), strokeWidth: z.number().positive().default(2) }),
  z.object({ type: z.literal("curved-line"), points: z.array(z.tuple([z.number(), z.number()])), color: z.string().default(DESIGN_TOKENS.primary.color), strokeWidth: z.number().positive().default(2), tension: z.number().default(0.5) }),
  z.object({ type: z.literal("arrow-connector"), from: z.tuple([z.number(), z.number()]), to: z.tuple([z.number(), z.number()]), label: z.string().optional(), color: z.string().default(DESIGN_TOKENS.primary.color), strokeWidth: z.number().positive().default(2) }),
  z.object({ type: z.literal("orthogonal-line"), start: z.tuple([z.number(), z.number()]), end: z.tuple([z.number(), z.number()]), color: z.string().default(DESIGN_TOKENS.primary.color), strokeWidth: z.number().positive().default(2) }),
  z.object({ type: z.literal("curved-arrow"), from: z.tuple([z.number(), z.number()]), to: z.tuple([z.number(), z.number()]), label: z.string().optional(), color: z.string().default(DESIGN_TOKENS.primary.color), strokeWidth: z.number().positive().default(2) }),
  z.object({ type: z.literal("circle"), center: z.tuple([z.number(), z.number()]), radius: z.number().positive().default(30), fill: z.string().default(APP_THEME.raised), stroke: z.string().default(DESIGN_TOKENS.primary.color), strokeWidth: z.number().positive().default(2) }),
  z.object({ type: z.literal("rounded-rectangle"), center: z.tuple([z.number(), z.number()]), width: z.number().positive().default(100), height: z.number().positive().default(50), radius: z.number().positive().default(8), fill: z.string().default(APP_THEME.raised), stroke: z.string().default(DESIGN_TOKENS.primary.color), strokeWidth: z.number().positive().default(2) }),
  z.object({ type: z.literal("arrow"), from: z.tuple([z.number(), z.number()]), to: z.tuple([z.number(), z.number()]), headSize: z.number().positive().default(10), color: z.string().default(DESIGN_TOKENS.primary.color), strokeWidth: z.number().positive().default(2) }),
  z.object({ type: z.literal("diamond"), center: z.tuple([z.number(), z.number()]), width: z.number().positive().default(60), height: z.number().positive().default(60), fill: z.string().default(APP_THEME.raised), stroke: z.string().default(DESIGN_TOKENS.primary.color), strokeWidth: z.number().positive().default(2) }),
  z.object({ type: z.literal("hexagon"), center: z.tuple([z.number(), z.number()]), radius: z.number().positive().default(40), fill: z.string().default(APP_THEME.raised), stroke: z.string().default(DESIGN_TOKENS.primary.color), strokeWidth: z.number().positive().default(2) }),
  z.object({ type: z.literal("formula-display"), expression: z.string().min(1).max(200), position: z.tuple([z.number(), z.number()]), fontSize: z.number().positive().default(24), color: z.string().default(APP_THEME.ink) }),
  z.object({ type: z.literal("formula-inline"), expression: z.string().min(1).max(100), inline: z.boolean().default(true), color: z.string().default(APP_THEME.ink) }),
  z.object({ type: z.literal("equation"), left: z.string().min(1).max(50), right: z.string().min(1).max(50), operator: z.enum(["=", "≠", "<", ">", "≤", "≥"]).default("=") }),
  z.object({ type: z.literal("function-plot"), expression: z.string().min(1).max(100), domain: z.tuple([z.number(), z.number()]).default([-10, 10]), range: z.tuple([z.number(), z.number()]).default([-10, 10]), lineColor: z.string().default(DESIGN_TOKENS.primary.color), lineWidth: z.number().positive().default(2), fillArea: z.boolean().default(false) }),
  z.object({ type: z.literal("function-sine"), amplitude: z.number().positive().default(1), frequency: z.number().positive().default(1), phase: z.number().default(0), verticalShift: z.number().default(0), lineColor: z.string().default(DESIGN_TOKENS.primary.color) }),
  z.object({ type: z.literal("function-parabola"), vertex: z.tuple([z.number(), z.number()]), focus: z.tuple([z.number(), z.number()]), directrix: z.tuple([z.number(), z.number()]), lineColor: z.string().default(DESIGN_TOKENS.primary.color) }),
  z.object({ type: z.literal("icon-atom"), style: z.enum(["simple", "detailed", "planetary"]).default("detailed"), size: z.number().positive().default(48), color: z.string().default(DESIGN_TOKENS.primary.color) }),
  z.object({ type: z.literal("icon-molecule"), typeName: z.enum(["water", "co2", "oxygen", "hydrogenPeroxide"]).default("water"), size: z.number().positive().default(48), color: z.string().default(DESIGN_TOKENS.primary.color) }),
  z.object({ type: z.literal("icon-microscope"), style: z.enum(["compound", "simple", "electron"]).default("compound"), size: z.number().positive().default(48), color: z.string().default(DESIGN_TOKENS.primary.color) }),
  z.object({ type: z.literal("icon-flask"), content: z.enum(["liquid", "powder", "gas"]).default("liquid"), color: z.string().default(DESIGN_TOKENS.primary.color) }),
  z.object({ type: z.literal("icon-battery"), charge: z.number().min(0).max(100).default(100), style: z.enum(["simple", "detailed"]).default("detailed"), size: z.number().positive().default(48), color: z.string().default(DESIGN_TOKENS.primary.color) }),
  z.object({ type: z.literal("icon-globe"), showGrid: z.boolean().default(false), showLines: z.boolean().default(true), size: z.number().positive().default(48), color: z.string().default(DESIGN_TOKENS.primary.color) }),
  z.object({ type: z.literal("icon-camera"), lensType: z.enum(["simple", "macro", "telephoto"]).default("simple"), aperture: z.number().positive().default(2.8), size: z.number().positive().default(48), color: z.string().default(DESIGN_TOKENS.primary.color) }),
  z.object({ type: z.literal("icon-calculator"), theme: z.enum(["basic", "scientific", "programming"]).default("basic"), displayValue: z.string().default("0"), size: z.number().positive().default(48), color: z.string().default(DESIGN_TOKENS.primary.color) }),
  z.object({ type: z.literal("flowchart-start"), label: z.string().min(1).max(50), background: z.string().default(APP_THEME.surface), textColor: z.string().default(APP_THEME.ink) }),
  z.object({ type: z.literal("flowchart-process"), label: z.string().min(1).max(50), background: z.string().default(APP_THEME.surface), textColor: z.string().default(APP_THEME.ink) }),
  z.object({ type: z.literal("flowchart-decision"), label: z.string().min(1).max(50), background: z.string().default(APP_THEME.surface), textColor: z.string().default(APP_THEME.ink), yesColor: z.string().default(DESIGN_TOKENS.primary.color), noColor: z.string().default(DESIGN_TOKENS.danger.color) }),
  z.object({ type: z.literal("flowchart-terminator"), label: z.string().min(1).max(50), background: z.string().default(APP_THEME.surface), textColor: z.string().default(APP_THEME.ink) }),
  z.object({ type: z.literal("flowchart-arrow"), from: z.tuple([z.number(), z.number()]), to: z.tuple([z.number(), z.number()]), label: z.string().optional(), arrowhead: z.enum(["standard", "open", "closed"]).default("standard") }),
  z.object({ type: z.literal("mind-map-node"), label: z.string().min(1).max(50), radius: z.number().positive().default(40), color: z.string().default(DESIGN_TOKENS.primary.color), connectionColor: z.string().default(APP_THEME.inkSoft) }),
  z.object({ type: z.literal("mind-map-connection"), from: z.tuple([z.number(), z.number()]), to: z.tuple([z.number(), z.number()]), color: z.string().default(APP_THEME.inkSoft), strokeWidth: z.number().positive().default(1) }),
  z.object({ type: z.literal("bar-chart"), data: z.array(z.object({ label: z.string(), value: z.number() })).min(1).max(20), barColor: z.string().default(DESIGN_TOKENS.primary.color), backgroundColor: z.string().default(APP_THEME.surface) }),
  z.object({ type: z.literal("pie-chart"), data: z.array(z.object({ label: z.string(), value: z.number() })).min(1).max(12), colors: z.array(z.string()).default([DESIGN_TOKENS.primary.color, DESIGN_TOKENS.accent.color, DESIGN_TOKENS.danger.color, DESIGN_TOKENS.success.color, DESIGN_TOKENS.info.color]) }),
  z.object({ type: z.literal("scatter-plot"), data: z.array(z.object({ x: z.number(), y: z.number() })).min(1).max(100), pointColor: z.string().default(DESIGN_TOKENS.primary.color), pointSize: z.number().positive().default(8), showGrid: z.boolean().default(true) }),
  z.object({ type: z.literal("table"), headers: z.array(z.string()).min(1).max(10), rows: z.array(z.array(z.string())).min(1).max(20), headersColor: z.string().default(DESIGN_TOKENS.primary.color), alternateRowColor: z.string().default(APP_THEME.surface), fontSize: z.number().positive().default(14) }),
  z.object({ type: z.literal("button"), label: z.string().min(1).max(30), primary: z.boolean().default(true), size: z.enum(["small", "medium", "large"]).default("medium"), color: z.string().default(DESIGN_TOKENS.primary.color), textColor: z.string().default(APP_THEME.raised) }),
  z.object({ type: z.literal("input-field"), placeholder: z.string().min(1).max(50), value: z.string().default(""), disabled: z.boolean().default(false), width: z.number().positive().default(200), color: z.string().default(DESIGN_TOKENS.primary.color) }),
  z.object({ type: z.literal("toggle-switch"), label: z.string().min(1).max(30), on: z.boolean().default(false), trackColor: z.string().default(DESIGN_TOKENS.primary.color), thumbColor: z.string().default(APP_THEME.raised) }),
  z.object({ type: z.literal("progress-bar"), progress: z.number().min(0).max(100).default(50), width: z.number().positive().default(200), height: z.number().positive().default(8), backgroundColor: z.string().default(APP_THEME.surface), progressColor: z.string().default(DESIGN_TOKENS.primary.color) }),
  z.object({ type: z.literal("group-start"), label: z.string().min(1).max(30), color: z.string().default(DESIGN_TOKENS.primary.color), strokeWidth: z.number().positive().default(2) }),
  z.object({ type: z.literal("group-end"), label: z.string().min(1).max(30), color: z.string().default(DESIGN_TOKENS.primary.color), strokeWidth: z.number().positive().default(2) }),
  z.object({ type: z.literal("connector-dot"), position: z.tuple([z.number(), z.number()]), size: z.number().positive().default(8), color: z.string().default(DESIGN_TOKENS.primary.color), label: z.string().optional() }),
  z.object({ type: z.literal("connector-arrowhead"), position: z.tuple([z.number(), z.number()]), size: z.number().positive().default(8), color: z.string().default(DESIGN_TOKENS.primary.color) }),
  z.object({ type: z.literal("collision-detection"), objects: z.array(z.object({ id: z.string() })).min(2).max(10), mode: z.enum(["static", "static"]).default("static") }),
]);

export type VisualElement = z.infer<typeof VisualElementSchema>;

export const VisualStyleTokens = {
  primary: DESIGN_TOKENS.primary.color,
  secondary: APP_THEME.ink,
  success: DESIGN_TOKENS.success.color,
  warning: DESIGN_TOKENS.warning.color,
  error: DESIGN_TOKENS.danger.color,
  background: APP_THEME.surface,
  card: APP_THEME.raised,
  textPrimary: APP_THEME.ink,
  textSecondary: APP_THEME.inkSoft,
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
  elementType: VisualElement["type"];
  config?: Record<string, unknown>;
  position?: { x: number; y: number };
  connections?: { from: VisualElementSpec; to: VisualElementSpec; type: "line" | "arrow" | "orthogonal"; label?: string }[];
}
