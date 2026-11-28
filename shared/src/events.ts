import { z } from "zod";
import { WorldDeltaSchema, NarrationSegmentSchema } from "./world.js";
import { ToolCallSchema, ToolResultSchema } from "./tools.js";
import { AgentModeSchema } from "./agent.js";

export const RealtimeEventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("run.started"),
    runId: z.string(),
    conversationId: z.string(),
    worldId: z.string(),
    createdAt: z.string().datetime(),
  }).strict(),
  z.object({
    type: z.literal("step"),
    runId: z.string(),
    index: z.number().int().nonnegative(),
    mode: AgentModeSchema,
    thought: z.string().optional(),
    call: ToolCallSchema,
    result: ToolResultSchema,
    revision: z.number().int().nonnegative(),
  }).strict(),
  WorldDeltaSchema,
  z.object({
    type: z.literal("text"),
    runId: z.string(),
    delta: z.string(),
  }).strict(),
  z.object({
    type: z.literal("narration"),
    runId: z.string(),
    segment: NarrationSegmentSchema,
    audioUrl: z.string().optional(),
  }).strict(),
  z.object({
    type: z.literal("agent_thought"),
    runId: z.string(),
    text: z.string(),
  }).strict(),
  z.object({
    type: z.literal("snapshot.request"),
    runId: z.string(),
    worldId: z.string(),
    revision: z.number().int().nonnegative(),
  }).strict(),
  z.object({
    type: z.literal("error"),
    runId: z.string().optional(),
    code: z.string(),
    message: z.string(),
    retryable: z.boolean(),
  }).strict(),
  z.object({
    type: z.literal("done"),
    runId: z.string(),
    revision: z.number().int().nonnegative(),
  }).strict(),
]);
export type RealtimeEvent = z.infer<typeof RealtimeEventSchema>;

export const AudioEventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("audio.start"),
    segmentId: z.string(),
    format: z.enum(["pcm_s16le", "mp3", "opus"]),
    sampleRate: z.number().int().positive(),
    channels: z.number().int().positive(),
  }).strict(),
  z.object({
    type: z.literal("audio.chunk"),
    segmentId: z.string(),
    index: z.number().int().nonnegative(),
    data: z.string(),
  }).strict(),
  z.object({
    type: z.literal("audio.end"),
    segmentId: z.string(),
    durationMs: z.number().nonnegative(),
    wordTimings: z.array(z.object({ word: z.string(), startMs: z.number(), endMs: z.number() }).strict()).optional(),
  }).strict(),
  z.object({
    type: z.literal("audio.error"),
    segmentId: z.string(),
    code: z.string(),
    message: z.string(),
  }).strict(),
]);
export type AudioEvent = z.infer<typeof AudioEventSchema>;
