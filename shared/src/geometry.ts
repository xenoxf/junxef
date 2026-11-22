import { z } from "zod";

export const Vec2Schema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
});
export type Vec2 = z.infer<typeof Vec2Schema>;

export const RectSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  w: z.number().finite().nonnegative(),
  h: z.number().finite().nonnegative(),
});
export type Rect = z.infer<typeof RectSchema>;

export const TransformSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  rotation: z.number().finite(),
  scaleX: z.number().finite().positive(),
  scaleY: z.number().finite().positive(),
  anchorX: z.number().finite().min(0).max(1),
  anchorY: z.number().finite().min(0).max(1),
});
export type Transform = z.infer<typeof TransformSchema>;

export const DEFAULT_TRANSFORM: Transform = {
  x: 0,
  y: 0,
  rotation: 0,
  scaleX: 1,
  scaleY: 1,
  anchorX: 0.5,
  anchorY: 0.5,
};

export const KeyframeSchema = z.object({
  t: z.number().finite().nonnegative(),
  value: z.number().finite(),
  easing: z
    .enum(["linear", "easeIn", "easeOut", "easeInOut", "back.out", "elastic.out"])
    .optional(),
});
export type Keyframe = z.infer<typeof KeyframeSchema>;
