import {
  DEFAULT_TRANSFORM,
  TransformSchema,
  VisualStyleSchema,
  WorldSchema,
  worldDurationMs,
  type Entity,
  type World,
  type WorldDelta,
  type WorldOp,
} from "@junxef/shared";

const TONE_COLORS: Record<string, string> = {
  neutral: "#94a3b8",
  primary: "#38bdf8",
  accent: "#ffd166",
  success: "#4ade80",
  warning: "#fb923c",
  danger: "#f87171",
  info: "#a78bfa",
};

const STYLE_KEYS = [
  "fill",
  "stroke",
  "strokeWidth",
  "opacity",
  "glow",
  "blur",
  "gradient",
  "tone",
  "emphasis",
] as const;

function descendants(entities: Record<string, Entity>, rootId: string): string[] {
  const found = new Set<string>([rootId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const entity of Object.values(entities)) {
      if (entity.parentId && found.has(entity.parentId) && !found.has(entity.id)) {
        found.add(entity.id);
        changed = true;
      }
    }
  }
  return [...found];
}

/** Reparenting an ancestor under its own child would create a cycle. */
function wouldCreateCycle(entities: Record<string, Entity>, id: string, parentId: string): boolean {
  if (id === parentId) return true;
  return descendants(entities, id).includes(parentId);
}

function arrowHeadPath(from: { x: number; y: number }, to: { x: number; y: number }, size = 12): string {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const left = `${to.x - size * Math.cos(angle - 0.5)} ${to.y - size * Math.sin(angle - 0.5)}`;
  const right = `${to.x - size * Math.cos(angle + 0.5)} ${to.y - size * Math.sin(angle + 0.5)}`;
  return `M ${to.x} ${to.y} L ${left} L ${right} Z`;
}

function applyStylePatch(entity: Entity, raw: unknown): void {
  if (!raw || typeof raw !== "object") return;
  const source = raw as Record<string, unknown>;
  const picked: Record<string, unknown> = {};
  for (const key of STYLE_KEYS) {
    if (source[key] !== undefined) picked[key] = source[key];
  }
  const parsed = VisualStyleSchema.partial().safeParse(picked);
  if (parsed.success) Object.assign(entity.style, parsed.data);
}

function applyOp(world: World, op: WorldOp, index: number): void {
  switch (op.op) {
    case "entity.create": {
      world.entities[op.entity.id] = op.entity;
      break;
    }
    case "entity.update": {
      const entity = world.entities[op.id];
      if (!entity) break;
      const patch = op.patch as Record<string, unknown>;
      if (patch.transform && typeof patch.transform === "object") {
        const parsed = TransformSchema.partial().safeParse(patch.transform);
        if (parsed.success) Object.assign(entity.transform, parsed.data);
      }
      applyStylePatch(entity, patch.style);
      if (typeof patch.label === "string") entity.meta = { ...entity.meta, label: patch.label };
      if (typeof patch.agentNote === "string") entity.meta = { ...entity.meta, agentNote: patch.agentNote };
      if (typeof patch.visible === "boolean") entity.style.opacity = patch.visible ? 1 : 0;
      if (patch.parentId === null || typeof patch.parentId === "string") {
        entity.parentId = patch.parentId === null ? undefined : patch.parentId;
      }
      break;
    }
    case "entity.delete": {
      for (const id of descendants(world.entities, op.id)) delete world.entities[id];
      world.bindings = world.bindings?.filter(
        (binding) => binding.fromId !== op.id && binding.toId !== op.id,
      );
      break;
    }
    case "entity.reparent": {
      const entity = world.entities[op.id];
      if (!entity) break;
      if (op.parentId && wouldCreateCycle(world.entities, op.id, op.parentId)) break;
      entity.parentId = op.parentId ?? undefined;
      break;
    }
    case "entity.animate": {
      const entity = world.entities[op.id];
      if (!entity) break;
      const meta = entity.meta ?? {};
      const animations = [...(meta.animations ?? [])].filter(
        (animation) => !(animation.part === op.part && animation.property === op.property),
      );
      const keyframes = [...op.keyframes].sort((a, b) => a.t - b.t);
      animations.push({
        part: op.part,
        property: op.property,
        keyframes,
        durationMs: op.durationMs,
        startMs: op.startMs ?? 0,
        loop: op.loop,
      });
      entity.meta = { ...meta, animations };
      break;
    }
    case "camera.set": {
      const next = {
        x: op.x,
        y: op.y,
        zoom: op.zoom ?? world.camera.zoom,
        rotation: op.rotation ?? world.camera.rotation,
      };
      world.camera = next;
      const durationMs = op.durationMs ?? 0;
      if (durationMs > 0 || op.atMs !== undefined) {
        const cue = { atMs: op.atMs ?? 0, ...next, durationMs };
        const cues = [...(world.cameraCues ?? [])].filter((item) => item.atMs !== cue.atMs);
        cues.push(cue);
        world.cameraCues = cues.sort((a, b) => a.atMs - b.atMs);
      }
      break;
    }
    case "timeline.control": {
      switch (op.action) {
        case "play": world.timeline.playing = true; break;
        case "pause": world.timeline.playing = false; break;
        case "seek": world.timeline.timeMs = op.value ?? 0; break;
        case "rate": world.timeline.rate = op.value ?? 1; break;
        case "loop": world.timeline.loop = op.value === undefined ? true : op.value > 0; break;
      }
      break;
    }
    case "annotate.arrow": {
      const id = `anno_${world.revision}_${index}`;
      const color = op.tone ? TONE_COLORS[op.tone] : TONE_COLORS.accent;
      const parts: Record<string, Entity> = {
        head: {
          id: `${id}.head`,
          kind: "path",
          parentId: id,
          layer: "annotations",
          transform: { ...DEFAULT_TRANSFORM, anchorX: 0, anchorY: 0 },
          style: { fill: color },
          geometry: { type: "path", d: arrowHeadPath(op.from, op.to) },
          meta: { role: "head" },
        },
      };
      if (op.label) {
        parts.label = {
          id: `${id}.label`,
          kind: "text",
          parentId: id,
          layer: "annotations",
          transform: {
            ...DEFAULT_TRANSFORM,
            x: (op.from.x + op.to.x) / 2 + 8,
            y: (op.from.y + op.to.y) / 2 - 10,
            anchorX: 0,
            anchorY: 0,
          },
          style: { fill: color },
          geometry: { type: "text", text: op.label, fontSize: 16 },
          meta: { role: "label" },
        };
      }
      world.entities[id] = {
        id,
        kind: "path",
        layer: "annotations",
        transform: { ...DEFAULT_TRANSFORM, anchorX: 0, anchorY: 0 },
        style: {
          stroke: color,
          strokeWidth: 3,
          tone: op.tone,
        },
        geometry: {
          type: "path",
          d: `M ${op.from.x} ${op.from.y} L ${op.to.x} ${op.to.y}`,
        },
        parts,
        meta: { role: "annotation", label: op.label },
      };
      break;
    }
    case "narrate.add": {
      const existing = world.narration.findIndex((segment) => segment.id === op.segment.id);
      if (existing >= 0) world.narration[existing] = op.segment;
      else world.narration.push(op.segment);
      break;
    }
    case "layer.add": {
      if (!world.layers.includes(op.name)) world.layers.push(op.name);
      break;
    }
    case "component.bind": {
      const bindings = world.bindings ?? [];
      const filtered = bindings.filter(
        (binding) => !(binding.fromId === op.binding.fromId && binding.toId === op.binding.toId),
      );
      world.bindings = [...filtered, op.binding];
      break;
    }
    case "scene.background": {
      world.viewport.background = op.background;
      break;
    }
    case "scene.renderer": {
      world.renderer = op.renderer;
      break;
    }
  }
}

/** Pure reducer: applies a validated delta and returns the next world revision. */
export function reduceWorld(current: World, delta: WorldDelta): World {
  const next = structuredClone(current);
  delta.ops.forEach((op, index) => applyOp(next, op, index));
  next.revision = delta.revision;
  next.timeline.durationMs = Math.max(next.timeline.durationMs, worldDurationMs(next));
  return WorldSchema.parse(next);
}
