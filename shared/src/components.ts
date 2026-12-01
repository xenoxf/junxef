import { z } from "zod";
import { Vec2Schema } from "./geometry.js";

export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

export const JsonValueSchema: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.string(),
    z.number().finite(),
    z.boolean(),
    z.null(),
    z.array(JsonValueSchema),
    z.record(z.string(), JsonValueSchema),
  ]),
);

export const DesignToneSchema = z.enum([
  "neutral",
  "primary",
  "accent",
  "success",
  "warning",
  "danger",
  "info",
]);
export type DesignTone = z.infer<typeof DesignToneSchema>;

export const EmphasisSchema = z.enum(["subtle", "normal", "strong"]);
export type Emphasis = z.infer<typeof EmphasisSchema>;

export const APP_THEME = {
  paper: "#ffffff",
  surface: "#f6f7f5",
  raised: "#ffffff",
  line: "#e3e6e1",
  lineStrong: "#d3d8d1",
  ink: "#1d211f",
  inkSoft: "#5c635e",
  inkFaint: "#949c95",
  accent: "#2f6b5f",
  accentStrong: "#245349",
  accentSoft: "#e9f0ef",
  danger: "#a84034",
} as const;

export const DESIGN_TOKENS: Record<DesignTone, { color: string; soft: string }> = {
  neutral: { color: APP_THEME.inkSoft, soft: APP_THEME.raised },
  primary: { color: APP_THEME.accent, soft: APP_THEME.raised },
  accent: { color: "#a5762f", soft: APP_THEME.raised },
  success: { color: "#3f7c53", soft: APP_THEME.raised },
  warning: { color: "#b26a33", soft: APP_THEME.raised },
  danger: { color: APP_THEME.danger, soft: APP_THEME.raised },
  info: { color: "#6b5b7a", soft: APP_THEME.raised },
};

export const ComponentNameSchema = z.enum([
  "rect",
  "ellipse",
  "line",
  "polyline",
  "path",
  "arrow",
  "text",
  "image",
  "group",
  "particle",
  "speechBubble",
  "calloutLabel",
  "dimensionLine",
  "vectorArrow",
  "badge",
  "stepCard",
  "equationCard",
  "functionPlot",
  "comparisonSplit",
  "orbitRing",
  "wavefront",
  "fieldGrid",
  "highlightFrame",
  "legend",
  "titleCard",
  "progressTrack",
  "flowConnector",
  "icon",
]);
export type ComponentName = z.infer<typeof ComponentNameSchema>;

export const ComponentPropTypeSchema = z.enum([
  "string",
  "number",
  "boolean",
  "vec2",
  "tone",
  "icon",
  "enum",
]);

export const ComponentPropSpecSchema = z
  .object({
    type: ComponentPropTypeSchema,
    description: z.string(),
    required: z.boolean().optional(),
    values: z.array(z.string()).optional(),
  })
  .strict();
export type ComponentPropSpec = z.infer<typeof ComponentPropSpecSchema>;

export const ComponentSpecSchema = z
  .object({
    name: ComponentNameSchema,
    title: z.string(),
    description: z.string(),
    parts: z.array(z.string()),
    props: z.record(z.string(), ComponentPropSpecSchema),
    example: z.string(),
  })
  .strict();
export type ComponentSpec = z.infer<typeof ComponentSpecSchema>;

export const ComponentInstanceSchema = z
  .object({
    id: z.string(),
    name: ComponentNameSchema,
    props: z.record(z.string(), JsonValueSchema),
    at: Vec2Schema,
    parentId: z.string().optional(),
    layer: z.string().optional(),
    note: z.string().optional(),
  })
  .strict();
export type ComponentInstance = z.infer<typeof ComponentInstanceSchema>;

export const ComponentBindingSchema = z
  .object({
    fromId: z.string(),
    toId: z.string(),
    anchor: Vec2Schema.optional(),
    precise: z.boolean().optional(),
    terminal: z.enum(["start", "end"]).optional(),
  })
  .strict();
export type ComponentBinding = z.infer<typeof ComponentBindingSchema>;
