import type { World, WorldDelta, WorldOp } from "@junxef/shared";

const MAX_COORD = 100_000;

export interface SanitizedDelta {
  delta: WorldDelta;
  warnings: string[];
}

const clamp = (value: number): number =>
  Math.max(-MAX_COORD, Math.min(MAX_COORD, value));

function uniqueId(base: string, used: Set<string>): string {
  let candidate = base;
  let n = 2;
  while (used.has(candidate)) {
    candidate = `${base}_${n++}`;
  }
  used.add(candidate);
  return candidate;
}

/**
 * Models make mistakes: duplicate ids, stale references, runaway coordinates.
 * Repair them before they reach the authoritative world. Inspired by
 * tldraw's AgentHelpers sanitization pattern.
 */
export function sanitizeDelta(world: World, input: WorldDelta): SanitizedDelta {
  const warnings: string[] = [];
  const delta = structuredClone(input);
  const used = new Set<string>(Object.keys(world.entities));
  const idMap = new Map<string, string>();

  for (const op of delta.ops) {
    if (op.op !== "entity.create") continue;
    const original = op.entity.id;
    if (used.has(original)) {
      const replacement = uniqueId(original, used);
      idMap.set(original, replacement);
      op.entity.id = replacement;
      warnings.push(`Duplicate id ${original} was renamed to ${replacement}`);
    } else {
      used.add(original);
    }
  }

  const remap = (id: string | undefined): string | undefined =>
    id ? (idMap.get(id) ?? id) : id;

  const validOps: WorldOp[] = [];
  for (const op of delta.ops) {
    switch (op.op) {
      case "entity.create": {
        op.entity.transform.x = clamp(op.entity.transform.x);
        op.entity.transform.y = clamp(op.entity.transform.y);
        validOps.push(op);
        break;
      }
      case "entity.update": {
        const id = remap(op.id);
        if (!id || !used.has(id)) {
          warnings.push(`Ignored update of unknown entity ${op.id}`);
          break;
        }
        op.id = id;
        validOps.push(op);
        break;
      }
      case "entity.delete":
      case "entity.reparent":
      case "entity.animate": {
        const id = remap(op.id);
        if (!id || !used.has(id)) {
          warnings.push(`Ignored operation on unknown entity ${op.id}`);
          break;
        }
        op.id = id;
        if (op.op === "entity.animate") {
          op.startMs = op.startMs === undefined ? 0 : Math.max(0, op.startMs);
        }
        validOps.push(op);
        break;
      }
      case "component.bind": {
        const fromId = remap(op.binding.fromId);
        const toId = remap(op.binding.toId);
        if (!fromId || !toId || !used.has(fromId) || !used.has(toId)) {
          warnings.push("Ignored binding with unknown entity");
          break;
        }
        op.binding.fromId = fromId;
        op.binding.toId = toId;
        validOps.push(op);
        break;
      }
      case "annotate.arrow": {
        op.from = { x: clamp(op.from.x), y: clamp(op.from.y) };
        op.to = { x: clamp(op.to.x), y: clamp(op.to.y) };
        validOps.push(op);
        break;
      }
      case "camera.set": {
        op.x = clamp(op.x);
        op.y = clamp(op.y);
        if (op.atMs !== undefined) op.atMs = Math.max(0, op.atMs);
        validOps.push(op);
        break;
      }
      default:
        validOps.push(op);
    }
  }

  if (validOps.length === 0) {
    warnings.push("All operations were discarded by sanitization");
  }

  delta.ops = validOps;
  return { delta, warnings };
}
