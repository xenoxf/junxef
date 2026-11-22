import { Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  DEFAULT_TRANSFORM,
  DESIGN_TOKENS,
  TOOL_NAMES,
  TOOL_SCHEMAS,
  ToolNameSchema,
  WorldDeltaSchema,
  type AgentMode,
  type ComponentName,
  type Entity,
  type JsonValue,
  type ToolCall,
  type ToolResult,
  type WorldOp,
} from "@junxef/shared";
import type { ToolContext, ToolExecutionResult } from "./tool-context";

export const MODE_TOOLS: Record<AgentMode, readonly string[]> = {
  planning: [
    "world.describe",
    "plan.write",
    "plan.update",
    "memory.remember",
    "memory.recall",
    "step.done",
  ],
  storyboard: [
    "world.describe",
    "component.list",
    "component.describe",
    "plan.update",
    "memory.recall",
    "narrate.say",
    "step.done",
  ],
  building: [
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
    "annotate.arrow",
    "annotate.highlight",
    "annotate.label",
    "annotate.measure",
    "annotate.split",
    "annotate.trail",
    "narrate.say",
    "world.commit",
    "world.branch",
    "world.rewind",
    "memory.remember",
    "memory.recall",
    "step.done",
  ],
  narrating: [
    "world.describe",
    "world.screenshot",
    "entity.query",
    "timeline.status",
    "timeline.control",
    "camera.set",
    "annotate.arrow",
    "annotate.highlight",
    "annotate.label",
    "narrate.say",
    "memory.recall",
    "step.done",
  ],
  reviewing: [
    "world.describe",
    "world.screenshot",
    "entity.query",
    "timeline.status",
    "plan.update",
    "memory.remember",
    "memory.recall",
    "step.done",
  ],
};

const newId = (prefix: string): string => `${prefix}_${randomUUID().replaceAll("-", "").slice(0, 12)}`;

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const json = (value: unknown): JsonValue => value as JsonValue;

@Injectable()
export class ToolRegistry {
  namesForMode(mode: AgentMode): string[] {
    return [...MODE_TOOLS[mode]];
  }

  /** OpenRouter-compatible tool definitions for the current mode. */
  definitionsForMode(mode: AgentMode): Array<Record<string, unknown>> {
    return this.namesForMode(mode).map((name) => {
      const key = name as keyof typeof TOOL_SCHEMAS;
      const schema = TOOL_SCHEMAS[key];
      return {
        type: "function",
        function: {
          name,
          description: schema.description ?? name,
          parameters: z.toJSONSchema(schema, { io: "input" }),
        },
      };
    });
  }

  async execute(input: ToolCall, ctx: ToolContext): Promise<ToolResult> {
    const direct = ToolNameSchema.safeParse(input.name);
    const dotted = input.name.includes("_")
      ? ToolNameSchema.safeParse(input.name.replaceAll("_", "."))
      : null;
    const parsedName = direct.success ? direct : dotted;
    if (!parsedName || !parsedName.success) {
      return this.failure(input.callId, "UNKNOWN_TOOL", `Unknown tool: ${input.name}`);
    }
    const name = parsedName.data;
    const schema = TOOL_SCHEMAS[name];
    const parsedArgs = schema.safeParse(input.args);
    if (!parsedArgs.success) {
      const detail = parsedArgs.error.issues
        .map((issue) => `${issue.path.join(".") || "root"}: ${issue.message}`)
        .join("; ");
      return this.failure(input.callId, "INVALID_ARGUMENTS", detail);
    }

    try {
      const result = await this.dispatch(name, parsedArgs.data, ctx);
      return {
        callId: input.callId,
        ok: true,
        data: json(result.data ?? {}),
        ...(result.control ? { control: result.control } : {}),
        revision: ctx.world.revision + 1,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return this.failure(input.callId, "EXECUTION_FAILED", message);
    }
  }

  private failure(callId: string, code: string, message: string): ToolResult {
    return { callId, ok: false, error: { code, message } };
  }

  private push(ctx: ToolContext, op: WorldOp): void {
    ctx.ops.push(op);
  }

  private async dispatch(
    name: string,
    args: Record<string, unknown>,
    ctx: ToolContext,
  ): Promise<ToolExecutionResult> {
    const world = ctx.world;

    switch (name) {
      case "world.describe": {
        const entities = Object.values(world.entities).map((entity) => ({
          id: entity.id,
          kind: entity.kind,
          component: entity.meta?.component,
          label: entity.meta?.label,
          x: Math.round(entity.transform.x),
          y: Math.round(entity.transform.y),
          parts: entity.parts ? Object.keys(entity.parts) : undefined,
        }));
        return {
          data: {
            worldId: world.id,
            revision: world.revision,
            viewport: world.viewport,
            camera: world.camera,
            timeline: world.timeline,
            renderer: world.renderer,
            layers: world.layers,
            entities,
            entityCount: entities.length,
            narrationCount: world.narration.length,
            bindings: world.bindings?.length ?? 0,
          },
        };
      }
      case "world.screenshot":
        return {
          data: { worldId: world.id, revision: world.revision, hint: "Frontend captures and uploads the stage snapshot" },
          control: { kind: "snapshot" },
        };
      case "entity.query": {
        const entities = Object.values(world.entities).filter((entity) => {
          if (typeof args.kind === "string" && entity.kind !== args.kind) return false;
          if (typeof args.component === "string" && entity.meta?.component !== args.component) return false;
          if (typeof args.label === "string" && entity.meta?.label !== args.label) return false;
          return true;
        });
        const limit = typeof args.limit === "number" ? args.limit : 20;
        return { data: { entities: entities.slice(0, limit).map((entity) => ({ id: entity.id, kind: entity.kind, label: entity.meta?.label, component: entity.meta?.component })) } };
      }
      case "timeline.status":
        return { data: { timeline: world.timeline, narration: world.narration.map((segment) => ({ id: segment.id, t: segment.t, status: segment.status })) } };

      case "component.list":
        return { data: { components: ctx.components.list(typeof args.query === "string" ? args.query : undefined, args.format === "detailed" ? "detailed" : "concise") } };
      case "component.describe":
        return { data: { component: ctx.components.describe(args.name as ComponentName) } };
      case "component.create": {
        const id = typeof args.id === "string" ? args.id : newId("e");
        const entity = ctx.components.instantiate(
          args.name as ComponentName,
          asRecord(args.props) as Record<string, JsonValue>,
          asRecord(args.at) as { x: number; y: number },
          id,
          {
            parentId: typeof args.parentId === "string" ? args.parentId : undefined,
            layer: typeof args.layer === "string" ? args.layer : undefined,
            note: typeof args.note === "string" ? args.note : undefined,
          },
        );
        this.push(ctx, { op: "entity.create", entity });
        return { data: { id } };
      }
      case "text.create": {
        const id = newId("txt");
        const tone = typeof args.tone === "string" ? args.tone : "neutral";
        const entity: Entity = {
          id,
          kind: "text",
          layer: "default",
          transform: { ...DEFAULT_TRANSFORM, ...(asRecord(args.at) as object), anchorX: 0, anchorY: 0 },
          style: { fill: DESIGN_TOKENS[tone as keyof typeof DESIGN_TOKENS]?.color ?? "#e2e8f0" },
          geometry: { type: "text", text: String(args.text ?? ""), fontSize: typeof args.fontSize === "number" ? args.fontSize : 20 },
        };
        this.push(ctx, { op: "entity.create", entity });
        return { data: { id } };
      }
      case "entity.group": {
        const id = newId("grp");
        const entity: Entity = {
          id,
          kind: "group",
          layer: "default",
          transform: { ...DEFAULT_TRANSFORM, anchorX: 0, anchorY: 0 },
          style: {},
          geometry: { type: "rect", w: 1, h: 1 },
          meta: { label: typeof args.name === "string" ? args.name : undefined },
        };
        this.push(ctx, { op: "entity.create", entity });
        for (const childId of args.ids as string[]) this.push(ctx, { op: "entity.reparent", id: childId, parentId: id });
        return { data: { id } };
      }
      case "layer.create":
        this.push(ctx, { op: "layer.add", name: String(args.name) });
        return { data: { name: args.name } };
      case "entity.update":
        this.push(ctx, { op: "entity.update", id: String(args.id), patch: asRecord(args.patch) as never });
        return { data: { id: args.id } };
      case "entity.animate":
        this.push(ctx, {
          op: "entity.animate",
          id: String(args.id),
          part: typeof args.part === "string" ? args.part : undefined,
          property: args.property as never,
          keyframes: args.keyframes as never,
          durationMs: args.durationMs as number,
          loop: typeof args.loop === "boolean" ? args.loop : undefined,
        });
        return { data: { id: args.id } };
      case "entity.style":
      case "annotate.highlight": {
        const tone = typeof args.tone === "string" ? args.tone : "accent";
        const color = DESIGN_TOKENS[tone as keyof typeof DESIGN_TOKENS]?.color ?? "#ffd166";
        const style: Record<string, unknown> = { tone, emphasis: typeof args.emphasis === "string" ? args.emphasis : "strong" };
        if (typeof args.highlight === "string") style.stroke = args.highlight;
        else style.stroke = color;
        this.push(ctx, { op: "entity.update", id: String(args.id), patch: { style } as never });
        return { data: { id: args.id } };
      }
      case "entity.delete":
        this.push(ctx, { op: "entity.delete", id: String(args.id) });
        return { data: { id: args.id } };
      case "entity.reparent":
        this.push(ctx, { op: "entity.reparent", id: String(args.id), parentId: (args.parentId as string | null) ?? null });
        return { data: { id: args.id } };
      case "component.bind":
        this.push(ctx, { op: "component.bind", binding: args.binding as never });
        return { data: { binding: args.binding } };
      case "camera.set":
        this.push(ctx, {
          op: "camera.set",
          x: args.x as number,
          y: args.y as number,
          zoom: typeof args.zoom === "number" ? args.zoom : undefined,
          rotation: typeof args.rotation === "number" ? args.rotation : undefined,
          durationMs: typeof args.durationMs === "number" ? args.durationMs : undefined,
        });
        return { data: { x: args.x, y: args.y } };
      case "timeline.control":
        this.push(ctx, { op: "timeline.control", action: args.action as never, value: typeof args.value === "number" ? args.value : undefined });
        return { data: { action: args.action } };
      case "world.commit":
        return { data: { revision: ctx.world.revision + 1, note: typeof args.note === "string" ? args.note : undefined } };
      case "world.branch": {
        const branch = await ctx.runtime.branch(ctx.worldId, String(args.name));
        return { data: { worldId: branch.id, revision: branch.revision }, control: { kind: "branch", value: branch.id } };
      }
      case "world.rewind": {
        const rewound = await ctx.runtime.rewind(ctx.worldId, args.revision as number);
        return { data: { worldId: rewound.id, revision: rewound.revision }, control: { kind: "rewind", value: rewound.revision } };
      }
      case "narrate.say": {
        const id = newId("nar");
        this.push(ctx, {
          op: "narrate.add",
          segment: {
            id,
            text: String(args.text),
            t: typeof args.t === "number" ? args.t : world.timeline.timeMs,
            rate: typeof args.rate === "number" ? args.rate : undefined,
            voice: typeof args.voice === "string" ? args.voice : undefined,
            status: "ready",
          },
        });
        return { data: { id, text: args.text } };
      }
      case "annotate.arrow":
      case "annotate.measure":
        this.push(ctx, {
          op: "annotate.arrow",
          from: args.from as { x: number; y: number },
          to: args.to as { x: number; y: number },
          label: typeof args.label === "string" ? args.label : undefined,
          tone: typeof args.tone === "string" ? (args.tone as never) : undefined,
        });
        return { data: { annotation: "arrow" } };
      case "annotate.label": {
        const id = newId("lbl");
        const entity: Entity = {
          id,
          kind: "text",
          layer: "annotations",
          transform: { ...DEFAULT_TRANSFORM, ...(asRecord(args.at) as object), anchorX: 0, anchorY: 0 },
          style: { fill: "#e2e8f0" },
          geometry: { type: "text", text: String(args.text), fontSize: 16 },
          meta: { role: "label", label: typeof args.targetId === "string" ? args.targetId : undefined },
        };
        this.push(ctx, { op: "entity.create", entity });
        return { data: { id } };
      }
      case "annotate.split": {
        const id = newId("split");
        const entity = ctx.components.instantiate(
          "comparisonSplit",
          asRecord(args) as Record<string, JsonValue>,
          (args.at as { x: number; y: number }) ?? { x: 0, y: 0 },
          id,
        );
        this.push(ctx, { op: "entity.create", entity });
        return { data: { id } };
      }
      case "annotate.trail": {
        const style: Record<string, unknown> = { opacity: 0.45, emphasis: "subtle" };
        this.push(ctx, { op: "entity.update", id: String(args.id), patch: { style } as never });
        return { data: { id: args.id } };
      }

      case "plan.write": {
        await ctx.cache.set(`plan:${ctx.sessionId}:${ctx.runId}`, JSON.stringify({ goal: args.goal, steps: args.steps }), 86400);
        return { data: { steps: (args.steps as unknown[]).length, goal: args.goal } };
      }
      case "plan.update": {
        const key = `plan:${ctx.sessionId}:${ctx.runId}`;
        const raw = await ctx.cache.get(key);
        if (!raw) return { data: { updated: false, reason: "no plan found" } };
        const plan = JSON.parse(raw) as { steps: Array<Record<string, unknown>> };
        const step = plan.steps[args.stepIndex as number];
        if (!step) return { data: { updated: false, reason: "step not found" } };
        Object.assign(step, asRecord(args.patch));
        await ctx.cache.set(key, JSON.stringify(plan), 86400);
        return { data: { updated: true } };
      }
      case "memory.remember": {
        const scope = typeof args.scope === "string" ? args.scope : "session";
        const key = `memory:${scope}:${ctx.sessionId}:${String(args.key)}`;
        await ctx.cache.set(key, String(args.value), 86400);
        const indexKey = `memory-index:${ctx.sessionId}`;
        const raw = await ctx.cache.get(indexKey);
        const index = raw ? (JSON.parse(raw) as string[]) : [];
        if (!index.includes(key)) index.push(key);
        await ctx.cache.set(indexKey, JSON.stringify(index), 86400);
        return { data: { key: args.key, scope } };
      }
      case "memory.recall": {
        const indexKey = `memory-index:${ctx.sessionId}`;
        const raw = await ctx.cache.get(indexKey);
        const index = raw ? (JSON.parse(raw) as string[]) : [];
        const needle = typeof args.query === "string" ? args.query.toLowerCase() : "";
        const memories: Array<{ key: string; value: string | null }> = [];
        for (const key of index) {
          if (!needle || key.toLowerCase().includes(needle)) {
            memories.push({ key, value: await ctx.cache.get(key) });
          }
        }
        return { data: { memories } };
      }
      case "step.done":
        return { data: { done: true, summary: typeof args.summary === "string" ? args.summary : undefined }, control: { kind: "done" } };
      default:
        return { data: { ignored: name } };
    }
  }

  /** Build the validated delta from accumulated operations. */
  buildDelta(ctx: ToolContext) {
    return WorldDeltaSchema.parse({
      type: "world_delta",
      worldId: ctx.worldId,
      revision: ctx.world.revision + 1,
      source: "agent",
      runId: ctx.runId,
      ops: ctx.ops,
    });
  }
}

export const ALL_TOOL_NAMES = TOOL_NAMES;
