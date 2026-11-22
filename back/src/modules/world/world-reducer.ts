import {
  DEFAULT_TRANSFORM,
  TransformSchema,
  VisualStyleSchema,
  WorldSchema,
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
      animations.push({
        part: op.part,
        property: op.property,
        keyframes: op.keyframes,
        durationMs: op.durationMs,
        loop: op.loop,
      });
      entity.meta = { ...meta, animations };
      break;
    }
    case "camera.set": {
      world.camera = {
        x: op.x,
        y: op.y,
        zoom: op.zoom ?? world.camera.zoom,
        rotation: op.rotation ?? world.camera.rotation,
      };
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
      world.entities[id] = {
        id,
        kind: "path",
        layer: "annotations",
        transform: { ...DEFAULT_TRANSFORM, anchorX: 0, anchorY: 0 },
        style: {
          stroke: op.tone ? TONE_COLORS[op.tone] : TONE_COLORS.accent,
          strokeWidth: 3,
          tone: op.tone,
        },
        geometry: {
          type: "path",
          d: `M ${op.from.x} ${op.from.y} L ${op.to.x} ${op.to.y}`,
        },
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
  next.timeline.durationMs = Math.max(
    next.timeline.durationMs,
    ...Object.values(next.entities)
      .flatMap((entity) => entity.meta?.animations ?? [])
      .map((animation) => animation.durationMs),
    0,
  );
  return WorldSchema.parse(next);
}
