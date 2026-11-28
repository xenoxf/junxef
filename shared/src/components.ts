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

/** Single source of truth for visual tokens, shared by backend and renderer. */
export const DESIGN_TOKENS: Record<DesignTone, { color: string; soft: string }> = {
  neutral: { color: "#94a3b8", soft: "#334155" },
  primary: { color: "#38bdf8", soft: "#0c4a6e" },
  accent: { color: "#ffd166", soft: "#78350f" },
  success: { color: "#4ade80", soft: "#14532d" },
  warning: { color: "#fb923c", soft: "#7c2d12" },
  danger: { color: "#f87171", soft: "#7f1d1d" },
  info: { color: "#a78bfa", soft: "#3730a3" },
};

/**
 * Canva-like reusable building blocks. The agent composes these; it never
 * hand-writes layout code for a domain. New components can be added here
 * without touching the agent loop.
 */
export const ComponentNameSchema = z.enum([
  // foundation primitives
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
  // semantic / pedagogical components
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
]);
export type ComponentName = z.infer<typeof ComponentNameSchema>;

export const ComponentPropTypeSchema = z.enum([
  "string",
  "number",
  "boolean",
  "vec2",
  "tone",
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
