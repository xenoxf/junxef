import { describe, expect, it, vi } from "vitest";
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
  query: vi.fn(async () => rows),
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
});
