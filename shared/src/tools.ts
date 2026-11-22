import { z } from "zod";
import { JsonValueSchema, ComponentNameSchema, DesignToneSchema } from "./components.js";
import { Vec2Schema, KeyframeSchema } from "./geometry.js";
import { AnimatedPropertySchema } from "./entity.js";

export const ToolNameSchema = z.enum([
  "world.describe",
  "world.screenshot",
  "entity.query",
  "timeline.status",
  "component.list",
  "component.describe",
  "component.create",
  "entity.group",
  "layer.create",
  "text.create",
  "entity.update",
  "entity.animate",
  "entity.style",
  "entity.delete",
  "entity.reparent",
  "component.bind",
  "camera.set",
  "timeline.control",
  "world.commit",
  "world.branch",
  "world.rewind",
  "narrate.say",
  "annotate.arrow",
  "annotate.highlight",
  "annotate.label",
  "annotate.measure",
  "annotate.split",
  "annotate.trail",
  "plan.write",
  "plan.update",
  "memory.remember",
  "memory.recall",
  "step.done",
]);
export type ToolName = z.infer<typeof ToolNameSchema>;

const EmptyArgs = z.object({}).strict();

export const TOOL_SCHEMAS = {
  "world.describe": EmptyArgs.describe("Inspect the current world: entities, camera, timeline and narration."),
  "world.screenshot": z.object({ width: z.number().int().positive().optional(), height: z.number().int().positive().optional() }).strict().describe("Capture the rendered stage as an image to visually verify your work."),
  "entity.query": z.object({ kind: z.string().optional(), label: z.string().optional(), component: ComponentNameSchema.optional(), limit: z.number().int().positive().max(100).optional() }).strict().describe("Query a small, filtered subset of entities. Prefer this over listing everything."),
  "timeline.status": EmptyArgs.describe("Get the current timeline position, rate and duration."),

  "component.list": z.object({ query: z.string().optional(), format: z.enum(["concise", "detailed"]).default("concise") }).strict().describe("Discover reusable components. Use concise by default."),
  "component.describe": z.object({ name: ComponentNameSchema }).strict().describe("Get the props, parts and a canonical example for one component."),
  "component.create": z.object({ id: z.string().optional(), name: ComponentNameSchema, props: z.record(z.string(), JsonValueSchema), at: Vec2Schema, parentId: z.string().optional(), layer: z.string().optional(), note: z.string().optional() }).strict().describe("Instantiate a reusable component in the world."),
  "entity.group": z.object({ ids: z.array(z.string()).min(2), name: z.string().optional() }).strict().describe("Group several entities so they move together."),
  "layer.create": z.object({ name: z.string() }).strict().describe("Create a new render layer."),
  "text.create": z.object({ text: z.string(), at: Vec2Schema, fontSize: z.number().positive().optional(), tone: DesignToneSchema.optional() }).strict().describe("Create a standalone text element."),

  "entity.update": z.object({ id: z.string(), patch: z.record(z.string(), JsonValueSchema) }).strict().describe("Patch an entity's transform, style or metadata."),
  "entity.animate": z.object({ id: z.string(), part: z.string().optional(), property: AnimatedPropertySchema, keyframes: z.array(KeyframeSchema).min(2), durationMs: z.number().positive(), loop: z.boolean().optional() }).strict().describe("Animate one property of an entity (or one named part) with keyframes."),
  "entity.style": z.object({ id: z.string(), part: z.string().optional(), tone: DesignToneSchema.optional(), emphasis: z.enum(["subtle", "normal", "strong"]).optional(), highlight: z.string().optional() }).strict().describe("Apply design tokens or a temporary highlight to an entity."),
  "entity.delete": z.object({ id: z.string() }).strict().describe("Delete an entity and its children."),
  "entity.reparent": z.object({ id: z.string(), parentId: z.string().nullable() }).strict().describe("Move an entity under a different parent."),
  "component.bind": z.object({ fromId: z.string(), toId: z.string(), anchor: Vec2Schema.optional(), precise: z.boolean().optional(), terminal: z.enum(["start", "end"]).optional() }).strict().describe("Bind an arrow or speech bubble to an entity so it follows it while animating."),

  "camera.set": z.object({ x: z.number().finite(), y: z.number().finite(), zoom: z.number().positive().optional(), rotation: z.number().finite().optional(), durationMs: z.number().nonnegative().optional() }).strict().describe("Pan or zoom the camera."),
  "timeline.control": z.object({ action: z.enum(["play", "pause", "seek", "rate", "loop"]), value: z.number().optional() }).strict().describe("Control playback: play, pause, seek to ms, or change rate."),
  "world.commit": z.object({ note: z.string().optional() }).strict().describe("Commit the current batch of operations atomically as a new revision."),
  "world.branch": z.object({ name: z.string() }).strict().describe("Create an alternative scenario from the current world state."),
  "world.rewind": z.object({ revision: z.number().int().nonnegative() }).strict().describe("Rewind the world to a previous revision."),

  "narrate.say": z.object({ text: z.string().min(1).max(220), t: z.number().nonnegative().optional(), rate: z.number().positive().optional(), voice: z.string().optional(), tone: DesignToneSchema.optional() }).strict().describe("Narrate one short segment. Keep each segment under 220 characters for reliable streaming."),

  "annotate.arrow": z.object({ from: Vec2Schema, to: Vec2Schema, label: z.string().optional(), tone: DesignToneSchema.optional() }).strict().describe("Draw an explanatory arrow between two points."),
  "annotate.highlight": z.object({ id: z.string(), part: z.string().optional(), tone: DesignToneSchema.optional() }).strict().describe("Highlight the detail you are explaining."),
  "annotate.label": z.object({ text: z.string(), at: Vec2Schema, targetId: z.string().optional() }).strict().describe("Place a label next to an entity."),
  "annotate.measure": z.object({ from: Vec2Schema, to: Vec2Schema, label: z.string().optional() }).strict().describe("Show a measured distance between two points."),
  "annotate.split": z.object({ left: z.string(), right: z.string(), at: Vec2Schema.optional() }).strict().describe("Compare two alternatives side by side."),
  "annotate.trail": z.object({ id: z.string(), length: z.number().positive().optional() }).strict().describe("Show the motion trail of a moving entity."),

  "plan.write": z.object({ goal: z.string(), steps: z.array(z.object({ title: z.string(), intent: z.string(), estimatedMs: z.number().positive().optional() }).strict()).min(1) }).strict().describe("Write your own lesson plan before building the scene."),
  "plan.update": z.object({ stepIndex: z.number().int().nonnegative(), patch: z.record(z.string(), JsonValueSchema) }).strict().describe("Update one step of your plan as you learn more."),
  "memory.remember": z.object({ key: z.string(), value: z.string(), scope: z.enum(["session", "learner", "world"]).default("session") }).strict().describe("Store a note for your future self."),
  "memory.recall": z.object({ query: z.string().optional(), scope: z.enum(["session", "learner", "world"]).optional() }).strict().describe("Recall notes you saved earlier."),
  "step.done": z.object({ summary: z.string().optional() }).strict().describe("Finish the current turn."),
} satisfies Record<ToolName, z.ZodType>;

export const TOOL_NAMES = Object.keys(TOOL_SCHEMAS) as ToolName[];

export const ToolCallSchema = z
  .object({
    callId: z.string(),
    name: ToolNameSchema,
    args: z.record(z.string(), JsonValueSchema),
  })
  .strict();
export type ToolCall = z.infer<typeof ToolCallSchema>;

export const ToolErrorSchema = z.object({ code: z.string(), message: z.string() }).strict();

export const ToolControlSchema = z
  .object({
    kind: z.enum(["branch", "rewind", "done", "snapshot"]),
    value: JsonValueSchema.optional(),
  })
  .strict();
export type ToolControl = z.infer<typeof ToolControlSchema>;

export const ToolResultSchema = z
  .object({
    callId: z.string(),
    ok: z.boolean(),
    data: JsonValueSchema.optional(),
    error: ToolErrorSchema.optional(),
    control: ToolControlSchema.optional(),
    revision: z.number().int().nonnegative().optional(),
  })
  .strict();
export type ToolResult = z.infer<typeof ToolResultSchema>;

export function parseToolArgs(name: ToolName, args: unknown) {
  return TOOL_SCHEMAS[name].safeParse(args);
}
