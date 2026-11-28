import { z } from "zod";
import { Vec2Schema, TransformSchema, KeyframeSchema } from "./geometry.js";
import {
  DesignToneSchema,
  EmphasisSchema,
  ComponentNameSchema,
  type ComponentName,
} from "./components.js";

export const EntityKindSchema = z.enum([
  "shape",
  "path",
  "text",
  "svg",
  "group",
  "particle",
  "image",
]);
export type EntityKind = z.infer<typeof EntityKindSchema>;

export const GeometrySchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("rect"), w: z.number().nonnegative(), h: z.number().nonnegative(), radius: z.number().nonnegative().optional() }).strict(),
  z.object({ type: z.literal("ellipse"), rx: z.number().nonnegative(), ry: z.number().nonnegative() }).strict(),
  z.object({ type: z.literal("line"), from: Vec2Schema, to: Vec2Schema }).strict(),
  z.object({ type: z.literal("polyline"), points: z.array(Vec2Schema), closed: z.boolean().optional() }).strict(),
  z.object({ type: z.literal("path"), d: z.string() }).strict(),
  z.object({ type: z.literal("text"), text: z.string(), fontSize: z.number().positive(), fontFamily: z.string().optional(), align: z.enum(["left", "center", "right"]).optional() }).strict(),
  z.object({ type: z.literal("svg"), markup: z.string() }).strict(),
  z.object({ type: z.literal("image"), url: z.string() }).strict(),
  z.object({ type: z.literal("particle"), count: z.number().int().positive(), spread: z.number().nonnegative() }).strict(),
]);
export type Geometry = z.infer<typeof GeometrySchema>;

export const VisualStyleSchema = z
  .object({
    fill: z.string().optional(),
    stroke: z.string().optional(),
    strokeWidth: z.number().nonnegative().optional(),
    opacity: z.number().min(0).max(1).optional(),
    glow: z.number().nonnegative().optional(),
    blur: z.number().nonnegative().optional(),
    gradient: z.string().optional(),
    tone: DesignToneSchema.optional(),
    emphasis: EmphasisSchema.optional(),
  })
  .strict();
export type VisualStyle = z.infer<typeof VisualStyleSchema>;

export const EntityPhysicsSchema = z
  .object({
    vx: z.number().finite(),
    vy: z.number().finite(),
    damping: z.number().min(0).max(1),
  })
  .strict();
export type EntityPhysics = z.infer<typeof EntityPhysicsSchema>;

export const AnimatedPropertySchema = z.enum(["x", "y", "rotation", "scaleX", "scaleY", "opacity"]);
export type AnimatedProperty = z.infer<typeof AnimatedPropertySchema>;

/**
 * An animation is a cue on the lesson clock. `startMs` lets the agent align a
 * movement with the exact narration beat instead of firing it when the tool is
 * called (which used to make every scene animate while it was still being
 * assembled).
 */
export const AnimationSchema = z
  .object({
    part: z.string().optional(),
    property: AnimatedPropertySchema,
    keyframes: z.array(KeyframeSchema).min(2),
    durationMs: z.number().positive(),
    startMs: z.number().nonnegative().default(0),
    loop: z.boolean().optional(),
  })
  .strict();
export type Animation = z.infer<typeof AnimationSchema>;

export interface Entity {
  id: string;
  kind: EntityKind;
  parentId?: string;
  layer: string;
  transform: z.infer<typeof TransformSchema>;
  style: VisualStyle;
  geometry?: Geometry;
  parts?: Record<string, Entity>;
  physics?: EntityPhysics;
  meta?: {
    label?: string;
    role?: string;
    agentNote?: string;
    component?: ComponentName;
    animations?: Animation[];
  };
}

export const EntitySchema: z.ZodType<Entity> = z.lazy(() =>
  z.object({
    id: z.string(),
    kind: EntityKindSchema,
    parentId: z.string().optional(),
    layer: z.string(),
    transform: TransformSchema,
    style: VisualStyleSchema,
    geometry: GeometrySchema.optional(),
    parts: z.record(z.string(), EntitySchema).optional(),
    physics: EntityPhysicsSchema.optional(),
    meta: z
      .object({
        label: z.string().optional(),
        role: z.string().optional(),
        agentNote: z.string().optional(),
        component: ComponentNameSchema.optional(),
        animations: z.array(AnimationSchema).optional(),
      })
      .strict()
      .optional(),
  }),
);
