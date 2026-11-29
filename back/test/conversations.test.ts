import { describe, expect, it, vi } from "vitest";
import type { ConfigService } from "@nestjs/config";
import { AuthService } from "../src/modules/auth/auth.service";
import { InMemoryCache } from "../src/infrastructure/redis/cache.adapter";
import { ConversationStore, type ConversationRecord } from "../src/infrastructure/postgres/conversation-store.js";

const record: ConversationRecord = {
  id: "conv_1",
  sessionId: "ses_1",
  userId: "usr_1",
  worldId: "world_1",
  title: "Derivadas",
  archived: false,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
  lastGoal: "Explica derivadas",
};

const fakeDb = (rows: unknown[] = []) => ({
  kind: "postgres" as const,
  query: vi.fn(async (_sql: string, _params?: readonly unknown[]) => rows),
  ping: async () => true,
  close: async () => undefined,
});

describe("ConversationStore", () => {
  it("crea el esquema y persiste una conversación cuando hay Postgres", async () => {
    const db = fakeDb();
    const store = new ConversationStore(db as never);
    await store.onModuleInit();
    expect(store.enabled).toBe(true);
    expect(db.query.mock.calls[0]?.[0]).toContain("CREATE TABLE IF NOT EXISTS conversations");
    await store.upsert(record);
    expect(db.query.mock.calls[1]?.[0]).toContain("INSERT INTO conversations");
    expect(db.query.mock.calls[1]?.[1]).toContain("Derivadas");
  });

  it("listea, filtra y renombra con sql parametrizado", async () => {
    const db = fakeDb([
      {
        id: record.id,
        session_id: record.sessionId,
        user_id: record.userId,
        world_id: record.worldId,
        title: record.title,
        archived: false,
        created_at: record.createdAt,
        updated_at: record.updatedAt,
        last_goal: record.lastGoal ?? null,
      },
    ]);
    const store = new ConversationStore(db as never);
    await store.onModuleInit();
    const list = await store.list("usr_1", { query: "deriv" });
    expect(list).toHaveLength(1);
    expect(list[0]?.title).toBe("Derivadas");
    const call = db.query.mock.calls.find((entry) => String(entry[0]).includes("SELECT * FROM conversations"));
    expect(String(call?.[0])).toContain("lower(title) LIKE");
    await store.setTitle(record.id, "usr_1", "Nuevo título");
    expect(db.query.mock.calls.at(-1)?.[1]).toEqual(["Nuevo título", expect.any(String), record.id, "usr_1"]);
  });

  it("se desactiva con el adaptador en memoria", async () => {
    const db = { kind: "memory" as const, query: vi.fn(async () => []), ping: async () => false, close: async () => undefined };
    const store = new ConversationStore(db as never);
    await store.onModuleInit();
    expect(store.enabled).toBe(false);
    expect(db.query).not.toHaveBeenCalled();
    expect(await store.list("usr_1")).toEqual([]);
  });

  it("claimOwner reasigna user_id y session_id en Postgres", async () => {
    const db = {
      kind: "postgres" as const,
      query: vi.fn(async (_sql: string, _params?: readonly unknown[]) =>
        _sql.startsWith("SELECT")
          ? [{ id: "conv_1", session_id: "guest-1", world_id: "world_1" }]
          : [],
      ),
      ping: async () => true,
      close: async () => undefined,
    };
    const store = new ConversationStore(db as never);
    await store.onModuleInit();

    expect(await store.claimOwner("guest-1", "usr-2")).toEqual([
      { id: "conv_1", sessionId: "guest-1", worldId: "world_1" },
    ]);
    const update = db.query.mock.calls.find(([sql]) => String(sql).includes("UPDATE conversations SET user_id"));
    expect(String(update?.[0])).toContain("session_id = $2 WHERE user_id = $3");
    expect(update?.[1]).toEqual(["usr-2", "usr-2", "guest-1"]);
  });

  it("claimOwner no ejecuta SQL en modo memoria", async () => {
    const db = { kind: "memory" as const, query: vi.fn(async () => []), ping: async () => false, close: async () => undefined };
    const store = new ConversationStore(db as never);
    await store.onModuleInit();
    expect(await store.claimOwner("guest-1", "usr-2")).toEqual([]);
    expect(db.query).not.toHaveBeenCalled();
  });
});

const config = { get: (_key: string, fallback?: unknown) => fallback } as unknown as ConfigService;
const mailer = { configured: false, sendPasswordReset: async () => undefined } as never;

describe("claimGuest con Postgres activo", () => {
  const setup = (claimOwner: (guestId: string, userId: string) => Promise<unknown>) => {
    const cache = new InMemoryCache();
    const store = { enabled: true, claimOwner } as never;
    return { cache, auth: new AuthService(cache, mailer, config, store) };
  };

  it("migra la propiedad en Postgres y replica índices con TTL largo", async () => {
    const claimOwner = vi.fn(async () => [{ id: "conv_1", sessionId: "guest-1", worldId: "world_1" }]);
    const { cache, auth } = setup(claimOwner);
    const guest = await auth.createGuest();
    await cache.set(`conversations:user:${guest.id}`, JSON.stringify(["conv_1"]));
    await cache.set(
      "conversation:conv_1",
      JSON.stringify({ id: "conv_1", userId: guest.id, sessionId: guest.id, worldId: "world_1" }),
    );
    await cache.set(`session-world:${guest.id}`, "world_1");
    const setSpy = vi.spyOn(cache, "set");

    await auth.claimGuest(guest.id, "usr-2");

    expect(claimOwner).toHaveBeenCalledWith(guest.id, "usr-2");
    const conversation = JSON.parse((await cache.get("conversation:conv_1"))!) as {
      userId: string;
      sessionId: string;
    };
    expect(conversation.userId).toBe("usr-2");
    expect(conversation.sessionId).toBe("usr-2");
    expect(await cache.get("world-owner:world_1")).toBe("usr-2");
    expect(await cache.get("session-world:usr-2")).toBe("world_1");
    expect(await cache.get(`conversations:user:${guest.id}`)).toBeNull();
    expect(JSON.parse((await cache.get("conversations:user:usr-2"))!)).toEqual(["conv_1"]);
    const longTtl = 30 * 24 * 60 * 60;
    expect(setSpy).toHaveBeenCalledWith(`conversations:user:usr-2`, '["conv_1"]', longTtl);
    expect(setSpy).toHaveBeenCalledWith("conversation:conv_1", expect.any(String), longTtl);
    expect(setSpy).toHaveBeenCalledWith("session-world:usr-2", "world_1", longTtl);
  });

  it("sigue migrando en caché si Postgres falla o está en modo memoria", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { cache, auth } = setup(async () => {
      throw new Error("Postgres caído");
    });
    const guest = await auth.createGuest();
    await cache.set(`conversations:user:${guest.id}`, JSON.stringify(["conv_2"]));
    await cache.set(
      "conversation:conv_2",
      JSON.stringify({ id: "conv_2", userId: guest.id, sessionId: guest.id, worldId: "world_2" }),
    );

    await expect(auth.claimGuest(guest.id, "usr-3")).resolves.toBeUndefined();
    const conversation = JSON.parse((await cache.get("conversation:conv_2"))!) as { userId: string };
    expect(conversation.userId).toBe("usr-3");
    expect(JSON.parse((await cache.get("conversations:user:usr-3"))!)).toEqual(["conv_2"]);
    errorSpy.mockRestore();
  });
});
