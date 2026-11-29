import {
  Inject,
  Injectable,
  Optional,
  BadRequestException,
  ConflictException,
  NotFoundException,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import {
  DEFAULT_SCENE_BACKGROUND,
  WorldSchema,
  WorldDeltaSchema,
  WorldSnapshotSchema,
  type World,
  type WorldDelta,
  type WorldSnapshot,
} from "@junxef/shared";
import {
  CACHE_PORT,
  WORLD_STORE_PORT,
  type CachePort,
  type WorldStorePort,
  type WorldEventRecord,
} from "../../domain/ports";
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
const ownerKey = (id: string): string => `world-owner:${id}`;
const WORLD_TTL_SECONDS = 30 * 24 * 60 * 60;
const MAX_CAS_ATTEMPTS = 8;

function parseWorld(raw: string | null): World | null {
  if (!raw) return null;
  try {
    return WorldSchema.parse(JSON.parse(raw));
  } catch {
    return null;
  }
}

function parseEvents(raw: string | null): WorldEvent[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as WorldEvent[]) : [];
  } catch {
    return [];
  }
}

function decodeRecord(record: WorldEventRecord): WorldEvent | null {
  try {
    return {
      worldId: record.worldId,
      revision: record.revision,
      delta: JSON.parse(record.delta) as WorldDelta,
      source: record.source,
      createdAt: record.createdAt,
    };
  } catch {
    return null;
  }
}

function encodeEvent(event: WorldEvent): WorldEventRecord {
  return {
    worldId: event.worldId,
    revision: event.revision,
    delta: JSON.stringify(event.delta),
    source: event.source,
    createdAt: event.createdAt,
  };
}

@Injectable()
export class WorldRuntime {
  private readonly locks = new Map<string, Promise<unknown>>();

  constructor(
    @Inject(CACHE_PORT) private readonly cache: CachePort,
    @Optional() @Inject(WORLD_STORE_PORT) private readonly store?: WorldStorePort,
  ) {}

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
    await this.cache.set(ownerKey(world.id), userId, WORLD_TTL_SECONDS);
    await this.persist(world, sessionId, userId);
    await this.cache.set(eventsKey(world.id), "[]", WORLD_TTL_SECONDS);
    return world;
  }

  async get(worldId: string): Promise<World | null> {
    if (this.store?.available) {
      try {
        const record = await this.store.getWorld(worldId);
        const fromDb = record ? parseWorld(record.state) : null;
        if (record && fromDb) {
          await this.cache.set(worldKey(worldId), record.state, WORLD_TTL_SECONDS);
          return fromDb;
        }
      } catch {
        // Cache fallback keeps the dev/memory path and transient DB outages safe.
      }
    }
    return parseWorld(await this.cache.get(worldKey(worldId)));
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
    // The event log is the source of truth: never advance the world before the
    // event is durably appended.
    await this.appendEvent(event);
    await this.persist(next);
    return { world: next, warnings };
  }

  async ownerOf(worldId: string): Promise<string | null> {
    if (this.store?.available) {
      try {
        const owner = await this.store.getOwner(worldId);
        if (owner) {
          await this.cache.set(ownerKey(worldId), owner, WORLD_TTL_SECONDS);
          return owner;
        }
      } catch {
        // fall through to cache
      }
    }
    return this.cache.get(ownerKey(worldId));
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
    return this.withLock(worldId, () => this.rewindLocked(worldId, revision));
  }

  private async rewindLocked(worldId: string, revision: number): Promise<World> {
    const current = await this.require(worldId);
    if (!Number.isInteger(revision) || revision < 0 || revision > current.revision) {
      throw new BadRequestException(`Revisión fuera de rango: 0..${current.revision}`);
    }
    const kept = (await this.readEvents(worldId))
      .filter((event) => event.revision <= revision)
      .sort((a, b) => a.revision - b.revision);

    // Rebuild from the empty world so timeline, narration and camera cues come
    // exclusively from the surviving events. Copying the current camera here
    // would leak future state into the rewound lesson.
    const replayed = kept.reduce(
      (world, event) => reduceWorld(world, event.delta),
      this.emptyWorld(worldId, current.title),
    );
    const actualRevision = kept.at(-1)?.revision ?? 0;
    replayed.revision = actualRevision;
    // reduceWorld recomputes timeline.durationMs from the surviving animation,
    // narration and camera cues, so the three stay in sync with the replay.
    await this.persist(replayed);
    await this.replaceEvents(worldId, kept, actualRevision);
    // A screenshot taken at a discarded revision must not describe the rewound world.
    await this.cache.del(`snapshot:${worldId}`);
    return replayed;
  }

  async branch(worldId: string, name: string): Promise<World> {
    return this.withLock(worldId, () => this.branchLocked(worldId, name));
  }

  private async branchLocked(worldId: string, name: string): Promise<World> {
    const source = await this.require(worldId);
    const owner = await this.ownerOf(worldId);
    const branch: World = {
      ...structuredClone(source),
      id: `w_${randomUUID().replaceAll("-", "").slice(0, 16)}`,
      title: name,
    };
    await this.persist(branch, undefined, owner ?? undefined);
    if (owner) await this.cache.set(ownerKey(branch.id), owner, WORLD_TTL_SECONDS);

    const copied = (await this.readEvents(worldId)).map((event) => ({
      ...event,
      worldId: branch.id,
    }));
    if (this.store?.available) {
      for (const event of copied) {
        const inserted = await this.store.appendEvent(encodeEvent(event));
        if (!inserted) {
          throw new ConflictException(
            `No se pudo copiar el evento ${event.revision} a la rama ${branch.id}`,
          );
        }
      }
    }
    await this.cache.set(eventsKey(branch.id), JSON.stringify(copied), WORLD_TTL_SECONDS);
    return branch;
  }

  private emptyWorld(id: string, title?: string): World {
    return WorldSchema.parse({
      id,
      revision: 0,
      title,
      viewport: { width: 1280, height: 720, background: DEFAULT_SCENE_BACKGROUND },
      camera: { x: 640, y: 360, zoom: 1, rotation: 0 },
      cameraCues: [],
      renderer: "svg",
      layers: ["default", "annotations"],
      entities: {},
      timeline: { timeMs: 0, rate: 1, playing: false, durationMs: 0 },
      narration: [],
    });
  }

  private async persist(world: World, sessionId?: string, ownerId?: string): Promise<void> {
    const state = JSON.stringify(world);
    await this.cache.set(worldKey(world.id), state, WORLD_TTL_SECONDS);
    if (sessionId) {
      await this.cache.set(`session-world:${sessionId}`, world.id);
    }
    if (this.store?.available) {
      const now = new Date().toISOString();
      await this.store.upsertWorld({
        id: world.id,
        ownerId: ownerId ?? null,
        sessionId: sessionId ?? null,
        title: world.title ?? null,
        revision: world.revision,
        state,
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  /**
   * Append through CAS: two pods can both read the same log, but only one of
   * them wins each compare-and-set; the loser retries with the newer value.
   */
  private async appendEvent(event: WorldEvent): Promise<void> {
    const key = eventsKey(event.worldId);
    let base: WorldEvent[] | null = null;

    if (this.store?.available) {
      // UNIQUE(world_id, revision) is the cross-pod guard even if both pods
      // read the same cache value.
      const inserted = await this.store.appendEvent(encodeEvent(event));
      if (!inserted) {
        throw new ConflictException(
          `El evento ${event.revision} ya existe para ${event.worldId}`,
        );
      }
    }

    for (let attempt = 0; attempt < MAX_CAS_ATTEMPTS; attempt++) {
      const expected = await this.cache.get(key);
      // On a retry another pod may have appended a newer revision: rebuild the
      // base from the durable log instead of clobbering its cache entry.
      if (this.store?.available) {
        base = (await this.storeLog(event.worldId)).filter(
          (entry) => entry.revision !== event.revision,
        );
      }
      const next = [...(base ?? parseEvents(expected)), event];
      if (
        await this.cache.compareAndSet(
          key,
          expected,
          JSON.stringify(next),
          WORLD_TTL_SECONDS,
        )
      ) {
        return;
      }
    }
    throw new ConflictException(
      `No se pudo anexar el evento ${event.revision} de ${event.worldId}`,
    );
  }

  private async replaceEvents(
    worldId: string,
    kept: WorldEvent[],
    revision: number,
  ): Promise<void> {
    if (this.store?.available) {
      await this.store.deleteEventsAfter(worldId, revision);
    }
    const key = eventsKey(worldId);
    for (let attempt = 0; attempt < MAX_CAS_ATTEMPTS; attempt++) {
      const expected = await this.cache.get(key);
      if (
        await this.cache.compareAndSet(
          key,
          expected,
          JSON.stringify(kept),
          WORLD_TTL_SECONDS,
        )
      ) {
        return;
      }
    }
    throw new ConflictException(`No se pudo rebobinar el log de ${worldId}`);
  }

  private async storeLog(worldId: string): Promise<WorldEvent[]> {
    if (!this.store?.available) return [];
    const rows = await this.store.getEvents(worldId);
    return rows.map(decodeRecord).filter((event): event is WorldEvent => event !== null);
  }

  /** Postgres is authoritative when active; Redis remains the fallback. */
  private async readEvents(worldId: string): Promise<WorldEvent[]> {
    const cached = parseEvents(await this.cache.get(eventsKey(worldId)));
    if (this.store?.available) {
      try {
        const fromDb = await this.storeLog(worldId);
        if (fromDb.length > 0) {
          const expected = await this.cache.get(eventsKey(worldId));
          await this.cache.compareAndSet(
            eventsKey(worldId),
            expected,
            JSON.stringify(fromDb),
            WORLD_TTL_SECONDS,
          );
          return fromDb;
        }
      } catch {
        // fall back to the cached log
      }
    }
    return cached;
  }
}
