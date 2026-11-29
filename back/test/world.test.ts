import { describe, expect, it } from "vitest";
import { DEFAULT_TRANSFORM, type WorldDelta } from "@junxef/shared";
import type { WorldEventRecord, WorldRecord, WorldStorePort } from "../src/domain/ports";
import { InMemoryCache } from "../src/infrastructure/redis/cache.adapter";
import { WorldRuntime } from "../src/modules/world/world-runtime";

const runtime = () => new WorldRuntime(new InMemoryCache());

const createEntityDelta = (worldId: string, revision: number, id: string): WorldDelta => ({
  type: "world_delta",
  worldId,
  revision,
  source: "agent",
  ops: [
    {
      op: "entity.create",
      entity: {
        id,
        kind: "shape",
        layer: "default",
        transform: { ...DEFAULT_TRANSFORM, x: 200, y: 100 },
        style: { tone: "accent" },
      },
    },
  ],
});

/** Minimal durable store: enough to prove the cache is no longer the source of truth. */
class FakeWorldStore implements WorldStorePort {
  readonly available = true;
  readonly worlds = new Map<string, WorldRecord>();
  readonly events = new Map<string, WorldEventRecord[]>();

  async upsertWorld(world: WorldRecord): Promise<void> {
    const previous = this.worlds.get(world.id);
    this.worlds.set(world.id, {
      ...world,
      ownerId: world.ownerId ?? previous?.ownerId ?? null,
      sessionId: world.sessionId ?? previous?.sessionId ?? null,
    });
  }

  async getWorld(worldId: string): Promise<WorldRecord | null> {
    return this.worlds.get(worldId) ?? null;
  }

  async getOwner(worldId: string): Promise<string | null> {
    return this.worlds.get(worldId)?.ownerId ?? null;
  }

  async appendEvent(event: WorldEventRecord): Promise<boolean> {
    const list = this.events.get(event.worldId) ?? [];
    if (list.some((entry) => entry.revision === event.revision)) return false;
    list.push(event);
    this.events.set(event.worldId, list);
    return true;
  }

  async getEvents(worldId: string, afterRevision = 0): Promise<WorldEventRecord[]> {
    return (this.events.get(worldId) ?? []).filter((event) => event.revision > afterRevision);
  }

  async deleteEventsAfter(worldId: string, revision: number): Promise<void> {
    this.events.set(
      worldId,
      (this.events.get(worldId) ?? []).filter((event) => event.revision <= revision),
    );
  }
}

describe("world runtime", () => {
  it("creates an empty world at revision 0", async () => {
    const world = await runtime().create("session-1", "usr-1", "Mi lección");
    expect(world.revision).toBe(0);
    expect(world.entities).toEqual({});
    expect(world.renderer).toBe("svg");
    expect(world.title).toBe("Mi lección");
  });

  it("applies deltas atomically and increments the revision", async () => {
    const service = runtime();
    const world = await service.create("session-1", "usr-1");
    const result = await service.apply(createEntityDelta(world.id, 1, "messi"));

    expect(result.world.revision).toBe(1);
    expect(result.world.entities.messi?.transform.x).toBe(200);
    expect(result.warnings).toEqual([]);
    expect((await service.events(world.id)).length).toBe(1);
  });

  it("rejects stale revisions", async () => {
    const service = runtime();
    const world = await service.create("session-1", "usr-1");
    await expect(service.apply(createEntityDelta(world.id, 2, "a"))).rejects.toThrow();
  });

  it("renames duplicate ids and discards stale references", async () => {
    const service = runtime();
    const world = await service.create("session-1", "usr-1");
    await service.apply(createEntityDelta(world.id, 1, "ball"));

    const result = await service.apply({
      type: "world_delta",
      worldId: world.id,
      revision: 2,
      source: "agent",
      ops: [
        ...createEntityDelta(world.id, 2, "ball").ops,
        { op: "entity.delete", id: "does-not-exist" },
        {
          op: "entity.animate",
          id: "ball",
          property: "x",
          durationMs: 500,
          keyframes: [
            { t: 0, value: 0 },
            { t: 500, value: 100 },
          ],
        },
      ],
    });

    expect(result.world.entities.ball_2).toBeDefined();
    expect(result.world.entities.ball).toBeDefined();
    expect(result.world.entities.ball_2?.meta?.animations?.length).toBe(1);
    expect(result.warnings.some((warning) => warning.includes("unknown entity"))).toBe(true);
  });

  it("rewinds and branches from the event log", async () => {
    const service = runtime();
    const world = await service.create("session-1", "usr-1");
    await service.apply(createEntityDelta(world.id, 1, "a"));
    await service.apply(createEntityDelta(world.id, 2, "b"));

    const rewound = await service.rewind(world.id, 1);
    expect(rewound.revision).toBe(1);
    expect(Object.keys(rewound.entities)).toEqual(["a"]);

    const branched = await service.branch(world.id, "alternativa");
    expect(branched.id).not.toBe(world.id);
    expect(branched.title).toBe("alternativa");
    expect((await service.get(branched.id))?.revision).toBe(1);
  });

  it("keeps both events when two runtimes append concurrently (CAS)", async () => {
    const cache = new InMemoryCache();
    const podA = new WorldRuntime(cache);
    const podB = new WorldRuntime(cache);
    const world = await podA.create("session-1", "usr-1");

    await Promise.all([
      podA.apply(createEntityDelta(world.id, 1, "from-a")),
      podB.apply(createEntityDelta(world.id, 1, "from-b")),
    ]);

    const events = await podA.events(world.id);
    expect(events).toHaveLength(2);
    expect(events.map((event) => event.delta.ops[0])).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ entity: expect.objectContaining({ id: "from-a" }) }),
        expect.objectContaining({ entity: expect.objectContaining({ id: "from-b" }) }),
      ]),
    );
  });

  it("rewinds a branch without touching the source world", async () => {
    const service = runtime();
    const world = await service.create("session-1", "usr-1");
    await service.apply({
      type: "world_delta",
      worldId: world.id,
      revision: 1,
      source: "agent",
      ops: [
        ...createEntityDelta(world.id, 1, "a").ops,
        { op: "narrate.add", segment: { id: "s1", text: "Hola", t: 0, status: "pending" } },
        { op: "camera.set", x: 10, y: 20, atMs: 1000, durationMs: 200 },
      ],
    });
    const branched = await service.branch(world.id, "rama");
    expect(await service.ownerOf(branched.id)).toBe("usr-1");
    expect((await service.events(branched.id)).map((event) => event.revision)).toEqual([1]);

    await service.apply(createEntityDelta(branched.id, 2, "b"));
    const rewound = await service.rewind(branched.id, 1);

    expect(rewound.revision).toBe(1);
    expect(Object.keys(rewound.entities)).toEqual(["a"]);
    expect(rewound.narration.map((segment) => segment.id)).toEqual(["s1"]);
    expect(rewound.cameraCues).toHaveLength(1);
    expect(rewound.timeline.durationMs).toBeGreaterThanOrEqual(1200);
    expect((await service.events(branched.id)).map((event) => event.revision)).toEqual([1]);
    expect((await service.get(world.id))?.revision).toBe(1);
    expect((await service.events(world.id)).map((event) => event.revision)).toEqual([1]);
  });

  it("reads worlds and events from Postgres when the cache expires", async () => {
    const cache = new InMemoryCache();
    const store = new FakeWorldStore();
    const service = new WorldRuntime(cache, store);
    const world = await service.create("session-1", "usr-1");
    await service.apply(createEntityDelta(world.id, 1, "a"));
    await service.apply(createEntityDelta(world.id, 2, "b"));

    await cache.del(`world:${world.id}`);
    await cache.del(`world-events:${world.id}`);
    await cache.del(`world-owner:${world.id}`);

    expect((await service.get(world.id))?.revision).toBe(2);
    expect((await service.ownerOf(world.id))).toBe("usr-1");
    expect((await service.events(world.id)).map((event) => event.revision)).toEqual([1, 2]);

    // New appends still work after the hot cache is gone.
    await service.apply(createEntityDelta(world.id, 3, "c"));
    expect((await service.events(world.id)).map((event) => event.revision)).toEqual([1, 2, 3]);
  });
});
