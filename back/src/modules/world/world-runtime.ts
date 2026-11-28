import { Inject, Injectable, BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import {
  WorldSchema,
  WorldDeltaSchema,
  WorldSnapshotSchema,
  type World,
  type WorldDelta,
  type WorldSnapshot,
} from "@junxef/shared";
import { CACHE_PORT, type CachePort } from "../../domain/ports";
import { reduceWorld } from "./world-reducer";
import { sanitizeDelta } from "./sanitize";
import { sanitizeEntity } from "../security/svg-sanitizer";

export interface WorldEvent {
  worldId: string;
  revision: number;
  delta: WorldDelta;
  source: string;
  createdAt: string;
}

export interface ApplyResult {
  world: World;
  warnings: string[];
}

const worldKey = (id: string): string => `world:${id}`;
const eventsKey = (id: string): string => `world-events:${id}`;
const WORLD_TTL_SECONDS = 30 * 24 * 60 * 60;

@Injectable()
export class WorldRuntime {
  private readonly locks = new Map<string, Promise<unknown>>();

  constructor(@Inject(CACHE_PORT) private readonly cache: CachePort) {}

  /** Serialize mutations of the same world so revision checks are atomic. */
  private async withLock<T>(worldId: string, task: () => Promise<T>): Promise<T> {
    const prior = this.locks.get(worldId) ?? Promise.resolve();
    const run = prior.then(task, task);
    const clean = run.then(() => undefined, () => undefined);
    this.locks.set(worldId, clean);
    try {
      return await run;
    } finally {
      if (this.locks.get(worldId) === clean) this.locks.delete(worldId);
    }
  }

  async create(sessionId: string, userId: string, title?: string): Promise<World> {
    const world = this.emptyWorld(
      `w_${randomUUID().replaceAll("-", "").slice(0, 16)}`,
      title,
    );
    await this.cache.set(`world-owner:${world.id}`, userId, 30 * 24 * 60 * 60);
    await this.persist(world, sessionId);
    await this.cache.set(eventsKey(world.id), "[]", WORLD_TTL_SECONDS);
    return world;
  }

  async get(worldId: string): Promise<World | null> {
    const raw = await this.cache.get(worldKey(worldId));
    if (!raw) return null;
    try {
      return WorldSchema.parse(JSON.parse(raw));
    } catch {
      return null;
    }
  }

  async require(worldId: string): Promise<World> {
    const world = await this.get(worldId);
    if (!world) throw new NotFoundException(`World ${worldId} not found`);
    return world;
  }

  async apply(delta: WorldDelta): Promise<ApplyResult> {
    return this.withLock(delta.worldId, () => this.applyLocked(delta));
  }

  private async applyLocked(delta: WorldDelta): Promise<ApplyResult> {
    const parsed = WorldDeltaSchema.parse(delta);
    const current = await this.require(parsed.worldId);
    if (parsed.revision !== current.revision + 1) {
      throw new ConflictException(
        `Revision conflict: expected ${current.revision + 1}, got ${parsed.revision}`,
      );
    }
    const { delta: clean, warnings } = sanitizeDelta(current, parsed);
    clean.ops = clean.ops.map((op) =>
      op.op === "entity.create" ? { ...op, entity: sanitizeEntity(op.entity) } : op,
    );
    if (clean.ops.length === 0) return { world: current, warnings };

    const next = reduceWorld(current, clean);
    const event: WorldEvent = {
      worldId: clean.worldId,
      revision: clean.revision,
      delta: clean,
      source: clean.source,
      createdAt: new Date().toISOString(),
    };
    await this.persist(next);
    await this.appendEvent(event);
    return { world: next, warnings };
  }

  async ownerOf(worldId: string): Promise<string | null> {
    return this.cache.get(`world-owner:${worldId}`);
  }

  async saveSnapshot(worldId: string, input: unknown): Promise<WorldSnapshot> {
    await this.require(worldId);
    const snapshot = WorldSnapshotSchema.parse({
      ...(input as Record<string, unknown>),
      worldId,
    });
    await this.cache.set(`snapshot:${worldId}`, JSON.stringify(snapshot), 3600);
    return snapshot;
  }

  async getSnapshot(worldId: string): Promise<WorldSnapshot | null> {
    const raw = await this.cache.get(`snapshot:${worldId}`);
    if (!raw) return null;
    try {
      return WorldSnapshotSchema.parse(JSON.parse(raw));
    } catch {
      return null;
    }
  }

  async events(worldId: string, afterRevision = 0): Promise<WorldEvent[]> {
    const all = await this.readEvents(worldId);
    return all.filter((event) => event.revision > afterRevision);
  }

  async rewind(worldId: string, revision: number): Promise<World> {
    const current = await this.require(worldId);
    if (!Number.isInteger(revision) || revision < 0 || revision > current.revision) {
      throw new BadRequestException(`Revisión fuera de rango: 0..${current.revision}`);
    }
    const events = await this.readEvents(worldId);
    const kept = events.filter((event) => event.revision <= revision);
    const replayed = kept.reduce(
      (world, event) => reduceWorld(world, event.delta),
      {
        ...this.emptyWorld(worldId, current.title),
        viewport: current.viewport,
        camera: current.camera,
        renderer: current.renderer,
        layers: [...current.layers],
      },
    );
    replayed.revision = kept.length ? (kept.at(-1)?.revision ?? 0) : 0;
    await this.persist(replayed);
    await this.cache.set(eventsKey(worldId), JSON.stringify(kept));
    return replayed;
  }

  async branch(worldId: string, name: string): Promise<World> {
    const source = await this.require(worldId);
    const branch: World = {
      ...structuredClone(source),
      id: `w_${randomUUID().replaceAll("-", "").slice(0, 16)}`,
      title: name,
    };
    const owner = await this.ownerOf(worldId);
    if (owner) await this.cache.set(`world-owner:${branch.id}`, owner, 30 * 24 * 60 * 60);
    await this.persist(branch);
    const events = (await this.readEvents(worldId)).map((event) => ({
      ...event,
      worldId: branch.id,
    }));
    await this.cache.set(eventsKey(branch.id), JSON.stringify(events));
    return branch;
  }

  private emptyWorld(id: string, title?: string): World {
    return WorldSchema.parse({
      id,
      revision: 0,
      title,
      viewport: { width: 1280, height: 720, background: "#0b1220" },
      camera: { x: 640, y: 360, zoom: 1, rotation: 0 },
      cameraCues: [],
      renderer: "svg",
      layers: ["default", "annotations"],
      entities: {},
      timeline: { timeMs: 0, rate: 1, playing: false, durationMs: 0 },
      narration: [],
    });
  }

  private async persist(world: World, sessionId?: string): Promise<void> {
    await this.cache.set(worldKey(world.id), JSON.stringify(world), WORLD_TTL_SECONDS);
    if (sessionId) {
      await this.cache.set(`session-world:${sessionId}`, world.id);
    }
  }

  private async appendEvent(event: WorldEvent): Promise<void> {
    const events = await this.readEvents(event.worldId);
    events.push(event);
    await this.cache.set(eventsKey(event.worldId), JSON.stringify(events), WORLD_TTL_SECONDS);
  }

  private async readEvents(worldId: string): Promise<WorldEvent[]> {
    const raw = await this.cache.get(eventsKey(worldId));
    if (!raw) return [];
    try {
      return JSON.parse(raw) as WorldEvent[];
    } catch {
      return [];
    }
  }
}
