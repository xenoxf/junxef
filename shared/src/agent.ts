import { z } from "zod";
import { ToolCallSchema, ToolResultSchema } from "./tools.js";

/**
 * Modes scope what the agent can see and do, mirroring the proven pattern
 * from tldraw's agent starter kit. They are not domain-specific.
 */
export const AgentModeSchema = z.enum([
  "planning",
  "storyboard",
  "building",
  "narrating",
  "reviewing",
]);
export type AgentMode = z.infer<typeof AgentModeSchema>;

export const LessonStepSchema = z
  .object({
    title: z.string(),
    intent: z.string(),
    estimatedMs: z.number().positive().optional(),
  })
  .strict();
export type LessonStep = z.infer<typeof LessonStepSchema>;

export const LessonPlanSchema = z
  .object({
    goal: z.string(),
    language: z.string().optional(),
    steps: z.array(LessonStepSchema).min(1),
  })
  .strict();
export type LessonPlan = z.infer<typeof LessonPlanSchema>;

export const AgentStepSchema = z
  .object({
    index: z.number().int().nonnegative(),
    mode: AgentModeSchema,
    thought: z.string().optional(),
    call: ToolCallSchema,
    result: ToolResultSchema,
    revision: z.number().int().nonnegative(),
    createdAt: z.string().datetime(),
  })
  .strict();
export type AgentStep = z.infer<typeof AgentStepSchema>;

export const MemoryScopeSchema = z.enum(["session", "learner", "world"]);
export type MemoryScope = z.infer<typeof MemoryScopeSchema>;

export const MemoryRecordSchema = z
  .object({
    key: z.string(),
    value: z.string(),
    scope: MemoryScopeSchema,
    createdAt: z.string().datetime(),
    expiresAt: z.string().datetime().optional(),
  })
  .strict();
export type MemoryRecord = z.infer<typeof MemoryRecordSchema>;
