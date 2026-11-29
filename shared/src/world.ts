import { z } from "zod";
import { EntitySchema } from "./entity.js";
import { KeyframeSchema } from "./geometry.js";
import { AnimatedPropertySchema } from "./entity.js";
import { DesignToneSchema, ComponentBindingSchema } from "./components.js";

export const WordTimingSchema = z
  .object({
    word: z.string(),
    startMs: z.number().nonnegative(),
    endMs: z.number().nonnegative(),
  })
  .strict();
export type WordTiming = z.infer<typeof WordTimingSchema>;

export const NarrationStatusSchema = z.enum([
  "pending",
  "synthesizing",
  "ready",
  "speaking",
  "done",
  "failed",
]);
export type NarrationStatus = z.infer<typeof NarrationStatusSchema>;

export const NarrationSegmentSchema = z
  .object({
    id: z.string(),
    text: z.string(),
    t: z.number().nonnegative(),
    durationMs: z.number().nonnegative().optional(),
    rate: z.number().positive().optional(),
    voice: z.string().optional(),
    language: z.string().optional(),
    wordTimings: z.array(WordTimingSchema).optional(),
    status: NarrationStatusSchema.default("pending"),
  })
  .strict();
export type NarrationSegment = z.infer<typeof NarrationSegmentSchema>;

export const CameraSchema = z
  .object({
    x: z.number().finite(),
    y: z.number().finite(),
    zoom: z.number().positive(),
    rotation: z.number().finite(),
  })
  .strict();
export type Camera = z.infer<typeof CameraSchema>;

/** A camera move on the lesson clock. Multiple cues compose a camera path. */
export const CameraCueSchema = z
  .object({
    atMs: z.number().nonnegative(),
    x: z.number().finite(),
    y: z.number().finite(),
    zoom: z.number().positive(),
    rotation: z.number().finite(),
    durationMs: z.number().nonnegative(),
  })
  .strict();
export type CameraCue = z.infer<typeof CameraCueSchema>;

export const TimelineSchema = z
  .object({
    timeMs: z.number().nonnegative(),
    rate: z.number().positive(),
    playing: z.boolean(),
    durationMs: z.number().nonnegative(),
    loop: z.boolean().optional(),
  })
  .strict();
export type Timeline = z.infer<typeof TimelineSchema>;

export const RendererSchema = z.enum(["svg", "pixi"]);
export type Renderer = z.infer<typeof RendererSchema>;

export const WorldSchema = z
  .object({
    id: z.string(),
    revision: z.number().int().nonnegative(),
    title: z.string().optional(),
    viewport: z
      .object({
        width: z.number().positive(),
        height: z.number().positive(),
        background: z.string(),
      })
      .strict(),
    camera: CameraSchema,
    cameraCues: z.array(CameraCueSchema).default([]),
    renderer: RendererSchema,
    layers: z.array(z.string()),
    entities: z.record(z.string(), EntitySchema),
    bindings: z.array(ComponentBindingSchema).optional(),
    timeline: TimelineSchema,
    narration: z.array(NarrationSegmentSchema),
  })
  .strict();
export type World = z.infer<typeof WorldSchema>;

export const EntityPatchSchema = z
  .object({
    transform: z
      .object({
        x: z.number().finite(),
        y: z.number().finite(),
        rotation: z.number().finite(),
        scaleX: z.number().finite(),
        scaleY: z.number().finite(),
        anchorX: z.number(),
        anchorY: z.number(),
      })
      .partial()
      .optional(),
    style: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
    parentId: z.string().nullable().optional(),
    label: z.string().optional(),
    agentNote: z.string().optional(),
    visible: z.boolean().optional(),
  })
  .strict();
export type EntityPatch = z.infer<typeof EntityPatchSchema>;

export const WorldOpSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("entity.create"), entity: EntitySchema }).strict(),
  z.object({ op: z.literal("entity.update"), id: z.string(), patch: EntityPatchSchema }).strict(),
  z.object({ op: z.literal("entity.delete"), id: z.string() }).strict(),
  z.object({ op: z.literal("entity.reparent"), id: z.string(), parentId: z.string().nullable() }).strict(),
  z.object({
    op: z.literal("entity.animate"),
    id: z.string(),
    part: z.string().optional(),
    property: AnimatedPropertySchema,
    keyframes: z.array(KeyframeSchema).min(2),
    durationMs: z.number().positive(),
    startMs: z.number().nonnegative().optional(),
    loop: z.boolean().optional(),
  }).strict(),
  z.object({
    op: z.literal("camera.set"),
    x: z.number().finite(),
    y: z.number().finite(),
    zoom: z.number().positive().optional(),
    rotation: z.number().finite().optional(),
    durationMs: z.number().nonnegative().optional(),
    atMs: z.number().nonnegative().optional(),
  }).strict(),
  z.object({
    op: z.literal("timeline.control"),
    action: z.enum(["play", "pause", "seek", "rate", "loop"]),
    value: z.number().optional(),
  }).strict(),
  z.object({
    op: z.literal("annotate.arrow"),
    from: z.object({ x: z.number(), y: z.number() }).strict(),
    to: z.object({ x: z.number(), y: z.number() }).strict(),
    label: z.string().optional(),
    tone: DesignToneSchema.optional(),
  }).strict(),
  z.object({ op: z.literal("narrate.add"), segment: NarrationSegmentSchema }).strict(),
  z.object({ op: z.literal("layer.add"), name: z.string() }).strict(),
  z.object({ op: z.literal("component.bind"), binding: ComponentBindingSchema }).strict(),
  z.object({ op: z.literal("scene.background"), background: z.string() }).strict(),
  z.object({ op: z.literal("scene.renderer"), renderer: RendererSchema }).strict(),
]);
export type WorldOp = z.infer<typeof WorldOpSchema>;

export const WorldDeltaSchema = z
  .object({
    type: z.literal("world_delta"),
    worldId: z.string(),
    revision: z.number().int().nonnegative(),
    ops: z.array(WorldOpSchema).min(1),
    source: z.enum(["agent", "user", "system"]),
    runId: z.string().optional(),
    note: z.string().optional(),
  })
  .strict();
export type WorldDelta = z.infer<typeof WorldDeltaSchema>;

export const WorldSnapshotSchema = z
  .object({
    worldId: z.string(),
    revision: z.number().int().nonnegative(),
    dataUrl: z.string().startsWith("data:image/"),
    width: z.number().positive(),
    height: z.number().positive(),
    capturedAt: z.string().datetime(),
  })
  .strict();
export type WorldSnapshot = z.infer<typeof WorldSnapshotSchema>;

/** Light paper tone used when a scene does not specify a background. */
export const DEFAULT_SCENE_BACKGROUND = "#f6f7f5";

/** Rough duration used to reserve timeline space before audio exists. */
export function estimateNarrationMs(text: string, rate = 1): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const wordsPerSecond = 2.6 * Math.max(0.25, rate);
  return Math.max(900, Math.round((words / wordsPerSecond) * 1000));
}

export function narrationEndMs(segment: NarrationSegment): number {
  return segment.t + (segment.durationMs ?? estimateNarrationMs(segment.text, segment.rate));
}

/**
 * The lesson ends when the last visual or spoken cue ends. Keeping this in one
 * place means the timeline, the stage clock and the agent all agree.
 */
export function worldDurationMs(world: World): number {
  const animationEnd = Object.values(world.entities).flatMap((entity) => {
    const own = (entity.meta?.animations ?? []).map(
      (animation) => animation.startMs + animation.durationMs,
    );
    const parts = Object.values(entity.parts ?? {}).flatMap((part) =>
      (part.meta?.animations ?? []).map(
        (animation) => animation.startMs + animation.durationMs,
      ),
    );
    return [...own, ...parts];
  });
  const narrationEnd = world.narration.map(narrationEndMs);
  const cameraEnd = (world.cameraCues ?? []).map((cue) => cue.atMs + cue.durationMs);
  return Math.max(0, ...animationEnd, ...narrationEnd, ...cameraEnd);
}
