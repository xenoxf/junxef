import { describe, expect, it } from "vitest";
import { DEFAULT_TRANSFORM, type WorldDelta } from "@junxef/shared";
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
});
