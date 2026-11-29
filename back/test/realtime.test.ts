import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { firstValueFrom, take, timeout, toArray } from "rxjs";
import { ForbiddenException, NotFoundException } from "@nestjs/common";
import type { AudioEvent, RealtimeEvent, WorldSnapshot } from "@junxef/shared";
import type { CachePort, EventStreamPort, StreamEntry } from "../src/domain/ports";
import type { AuthenticatedRequest } from "../src/modules/auth/auth.guard";
import { SseController } from "../src/modules/realtime/sse.controller";
import { NarrationGateway } from "../src/modules/realtime/narration.gateway";
import { NarrationBus } from "../src/modules/realtime/narration-bus";
import { SnapshotCoordinator } from "../src/modules/world/snapshot-coordinator";
import type { WebSocket } from "ws";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function memoryCache(initial: Record<string, string> = {}): CachePort & { store: Map<string, string> } {
  const store = new Map(Object.entries(initial));
  return {
    kind: "memory",
    store,
    get: vi.fn(async (key: string) => store.get(key) ?? null),
    set: vi.fn(async (key: string, value: string, _ttl?: number) => {
      store.set(key, value);
    }),
    compareAndSet: vi.fn(async (key: string, expected: string | null, value: string) => {
      if ((store.get(key) ?? null) !== expected) return false;
      store.set(key, value);
      return true;
    }),
    del: vi.fn(async (key: string) => {
      store.delete(key);
    }),
    ping: vi.fn(async () => true),
    close: vi.fn(async () => undefined),
  };
}

const textEvent = (runId: string, delta: string): RealtimeEvent => ({ type: "text", runId, delta });

function streamByCursor(cursors: Record<string, StreamEntry[]>): EventStreamPort {
  return {
    kind: "memory",
    read: vi.fn(async (_key: string, after = "0") => cursors[after] ?? []),
    append: vi.fn(async () => "1"),
    close: vi.fn(async () => undefined),
  };
}

const conversationCache = (userId = "usr-1") =>
  memoryCache({ "conversation:conv-1": JSON.stringify({ id: "conv-1", userId }) });
const request = (authOwnerId?: string) => ({ authOwnerId }) as AuthenticatedRequest;

describe("SseController", () => {
  it("returns 404 when the conversation is not cached", async () => {
    const controller = new SseController(streamByCursor({}), memoryCache());
    await expect(controller.stream("conv-1", request("usr-1"))).rejects.toBeInstanceOf(NotFoundException);
  });

  it("returns 403 when the conversation belongs to another owner", async () => {
    const controller = new SseController(streamByCursor({}), conversationCache("usr-other"));
    await expect(controller.stream("conv-1", request("usr-1"))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("treats a malformed cached conversation as not found", async () => {
    const controller = new SseController(streamByCursor({}), memoryCache({ "conversation:conv-1": "not json" }));
    await expect(controller.stream("conv-1", request("usr-1"))).rejects.toThrow("Conversación no encontrada");
  });

  it("replays from Last-Event-ID and prefers it over the after query parameter", async () => {
    const entries: StreamEntry[] = [{ id: "e6", event: textEvent("run-1", "hola") }];
    const events = streamByCursor({ e5: entries });
    const controller = new SseController(events, conversationCache());

    const received = await firstValueFrom(
      (await controller.stream("conv-1", request("usr-1"), "e5", "e0")).pipe(
        take(1),
        toArray(),
        timeout(1000),
      ),
    );
    expect(received).toEqual([{ id: "e6", type: "text", data: entries[0]!.event }]);
    expect(events.read).toHaveBeenCalledWith("conv-1", "e5");
  });

  it("uses the after query cursor when no Last-Event-ID is present", async () => {
    const entries: StreamEntry[] = [{ id: "e2", event: textEvent("run-1", "sig") }];
    const events = streamByCursor({ e1: entries });
    const controller = new SseController(events, conversationCache());

    const received = await firstValueFrom(
      (await controller.stream("conv-1", request("usr-1"), undefined, "e1")).pipe(
        take(1),
        toArray(),
        timeout(1000),
      ),
    );
    expect(received.map((message) => message.id)).toEqual(["e2"]);
    expect(events.read).toHaveBeenCalledWith("conv-1", "e1");
  });

  it("starts at cursor 0 and advances the cursor across polls without repeats", async () => {
    const events: EventStreamPort = {
      kind: "memory",
      read: vi.fn(async (_key: string, after = "0") => {
        if (after === "0") {
          return [
            { id: "e1", event: textEvent("run-1", "a") },
            { id: "e2", event: textEvent("run-1", "b") },
          ];
        }
        if (after === "e2") return [{ id: "e3", event: textEvent("run-1", "c") }];
        return [];
      }),
      append: vi.fn(async () => "1"),
      close: vi.fn(async () => undefined),
    };
    const controller = new SseController(events, conversationCache());

    const received = await firstValueFrom(
      (await controller.stream("conv-1", request("usr-1"))).pipe(take(3), toArray(), timeout(2000)),
    );
    expect(received.map((message) => message.id)).toEqual(["e1", "e2", "e3"]);
    const cursors = vi.mocked(events.read).mock.calls.map((call) => call[1]);
    expect(cursors[0]).toBe("0");
    expect(cursors).toContain("e2");
  });

  it("keeps the stream alive after a transient read failure", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let calls = 0;
    const events: EventStreamPort = {
      kind: "memory",
      read: vi.fn(async () => {
        calls += 1;
        if (calls === 1) throw new Error("redis down");
        return [{ id: "e9", event: textEvent("run-1", "recovered") }];
      }),
      append: vi.fn(async () => "1"),
      close: vi.fn(async () => undefined),
    };
    const controller = new SseController(events, conversationCache());

    const received = await firstValueFrom(
      (await controller.stream("conv-1", request("usr-1"))).pipe(take(1), toArray(), timeout(2000)),
    );
    expect(received.map((message) => message.id)).toEqual(["e9"]);
    expect(errorSpy).toHaveBeenCalledWith("[junxef] sse read conv-1", expect.any(Error));
  });

  it("clears the polling interval when the client unsubscribes", async () => {
    vi.useFakeTimers();
    const controller = new SseController(streamByCursor({}), conversationCache());
    const observable = await controller.stream("conv-1", request("usr-1"));
    expect(vi.getTimerCount()).toBe(0);
    const subscription = observable.subscribe();
    expect(vi.getTimerCount()).toBe(1);
    subscription.unsubscribe();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("NarrationGateway", () => {
  const fixedNow = new Date("2026-01-01T00:00:00.000Z");
  let bus: NarrationBus;
  let cache: ReturnType<typeof memoryCache>;
  let gateway: NarrationGateway;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(fixedNow);
    bus = new NarrationBus();
    cache = memoryCache();
    gateway = new NarrationGateway(bus, cache);
  });

  const socket = (readyState = 1) =>
    ({ readyState, send: vi.fn() }) as unknown as WebSocket & { send: ReturnType<typeof vi.fn> };
  const claim = (overrides: Record<string, unknown> = {}) =>
    JSON.stringify({ runId: "run-1", expiresAt: Date.now() + 60_000, ...overrides });

  it("sends a welcome frame on connect", () => {
    const client = socket();
    gateway.handleConnection(client);
    expect(client.send).toHaveBeenCalledWith(JSON.stringify({ type: "welcome" }));
  });

  it("rejects a subscribe message without a token", async () => {
    expect(await gateway.subscribe(socket(), {})).toEqual({ event: "error", data: { code: "MISSING_TOKEN" } });
    expect(cache.get).not.toHaveBeenCalled();
  });

  it("rejects an unknown token", async () => {
    expect(await gateway.subscribe(socket(), { token: "unknown" })).toEqual({
      event: "error",
      data: { code: "INVALID_TOKEN" },
    });
    expect(bus.listeners("run-1")).toBe(0);
  });

  it("rejects a malformed token payload", async () => {
    cache.store.set("stream-token:bad-json", "{not json");
    expect(await gateway.subscribe(socket(), { token: "bad-json" })).toEqual({
      event: "error",
      data: { code: "INVALID_TOKEN" },
    });
    expect(bus.listeners("run-1")).toBe(0);
  });

  it("rejects an expired token without consuming it", async () => {
    cache.store.set("stream-token:expired", claim({ expiresAt: Date.now() }));
    expect(await gateway.subscribe(socket(), { token: "expired" })).toEqual({
      event: "error",
      data: { code: "EXPIRED_TOKEN" },
    });
    expect(cache.del).not.toHaveBeenCalled();
    expect(bus.listeners("run-1")).toBe(0);
  });

  it("keeps a valid token reusable until expiry so a dropped socket can resubscribe", async () => {
    cache.store.set("stream-token:tok-1", claim());
    const client = socket();
    expect(await gateway.subscribe(client, { token: "tok-1" })).toEqual({
      event: "subscribed",
      data: { runId: "run-1" },
    });
    expect(cache.get).toHaveBeenCalledWith("stream-token:tok-1");
    expect(cache.del).not.toHaveBeenCalledWith("stream-token:tok-1");
    expect(bus.listeners("run-1")).toBe(1);
    expect(await gateway.subscribe(socket(), { token: "tok-1" })).toEqual({
      event: "subscribed",
      data: { runId: "run-1" },
    });
  });

  it("binds the token to the user authenticated by the handshake cookie", async () => {
    const auth = {
      validateSession: vi.fn(async () => ({ userId: "usr-1" })),
      validateGuest: vi.fn(async () => null),
    };
    const guarded = new NarrationGateway(bus, cache, auth as never);
    const client = socket();
    await guarded.handleConnection(
      client,
      { headers: { cookie: "junxef_session=ses-1" } } as never,
    );

    cache.store.set("stream-token:other", claim({ userId: "usr-2" }));
    expect(await guarded.subscribe(client, { token: "other" })).toEqual({
      event: "error", data: { code: "FORBIDDEN" },
    });

    cache.store.set("stream-token:mine", claim({ userId: "usr-1" }));
    expect(await guarded.subscribe(client, { token: "mine" })).toEqual({
      event: "subscribed", data: { runId: "run-1" },
    });
  });

  it("rejects a subscription from a socket with no valid session", async () => {
    const auth = { validateSession: vi.fn(async () => null), validateGuest: vi.fn(async () => null) };
    const guarded = new NarrationGateway(bus, cache, auth as never);
    const client = socket();
    await guarded.handleConnection(client, { headers: {} } as never);
    cache.store.set("stream-token:tok-anon", claim({ userId: "usr-1" }));
    expect(await guarded.subscribe(client, { token: "tok-anon" })).toEqual({
      event: "error", data: { code: "UNAUTHORIZED" },
    });
    expect(bus.listeners("run-1")).toBe(0);
  });

  it("broadcasts audio only to open sockets of the claimed run", async () => {
    cache.store.set("stream-token:tok-1", claim());
    const listener = socket();
    await gateway.subscribe(listener, { token: "tok-1" });
    const closed = socket(3);
    bus.register("run-1", closed);
    const otherRun = socket();
    bus.register("run-2", otherRun);

    const audio: AudioEvent = { type: "audio.chunk", segmentId: "seg-1", index: 0, data: "AAA" };
    bus.broadcast("run-1", audio);

    expect(listener.send).toHaveBeenCalledWith(JSON.stringify(audio));
    expect(closed.send).not.toHaveBeenCalled();
    expect(otherRun.send).not.toHaveBeenCalled();
  });

  it("unregisters the socket on disconnect", async () => {
    cache.store.set("stream-token:tok-1", claim());
    const client = socket();
    await gateway.subscribe(client, { token: "tok-1" });
    expect(bus.listeners("run-1")).toBe(1);

    gateway.handleDisconnect(client);
    expect(bus.listeners("run-1")).toBe(0);
  });
});

describe("SnapshotCoordinator", () => {
  const fixedNow = new Date("2026-01-01T00:00:00.000Z");
  const snapshot = (worldId: string, revision: number): WorldSnapshot => ({
    worldId,
    revision,
    dataUrl: "data:image/png;base64,AAAA",
    width: 800,
    height: 600,
    capturedAt: fixedNow.toISOString(),
  });

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(fixedNow);
  });

  it("resolves a waiter by runId when the uploaded revision matches", async () => {
    const coordinator = new SnapshotCoordinator();
    const pending = coordinator.waitFor("run-1", "world-1", 3, 5000);
    const snap = snapshot("world-1", 3);

    expect(coordinator.resolve("run-1", snap)).toBe(true);
    expect(await pending).toEqual(snap);
  });

  it("accepts a snapshot newer than the requested revision", async () => {
    const coordinator = new SnapshotCoordinator();
    const pending = coordinator.waitFor("run-1", "world-1", 3, 5000);
    const snap = snapshot("world-1", 5);

    expect(coordinator.resolve("run-1", snap)).toBe(true);
    expect(await pending).toEqual(snap);
  });

  it("caches an early snapshot and hands it to the later waiter on the same run", async () => {
    const coordinator = new SnapshotCoordinator();
    const snap = snapshot("world-1", 4);

    expect(coordinator.resolve("run-1", snap)).toBe(false);
    expect(await coordinator.waitFor("run-1", "world-1", 4, 1000)).toEqual(snap);
  });

  it("does not use a recent snapshot from another run", async () => {
    const coordinator = new SnapshotCoordinator();
    coordinator.resolve("run-1", snapshot("world-1", 1));
    let settled = false;
    const pending = coordinator.waitFor("run-2", "world-1", 1, 5000).then((value) => {
      settled = true;
      return value;
    });

    await Promise.resolve();
    expect(settled).toBe(false);
    const snap = snapshot("world-1", 1);
    expect(coordinator.resolve("run-2", snap)).toBe(true);
    expect(await pending).toEqual(snap);
  });

  it("discards the cached snapshot after 30 seconds", async () => {
    const coordinator = new SnapshotCoordinator();
    coordinator.resolve("run-1", snapshot("world-1", 1));
    await vi.advanceTimersByTimeAsync(30_001);

    let settled = false;
    const pending = coordinator.waitFor("run-1", "world-1", 1, 5000).then((value) => {
      settled = true;
      return value;
    });
    await Promise.resolve();
    expect(settled).toBe(false);
    const fresh = snapshot("world-1", 2);
    expect(coordinator.resolve("run-1", fresh)).toBe(true);
    expect(await pending).toEqual(fresh);
  });

  it("resolves null on timeout and stops waiting for that upload", async () => {
    const coordinator = new SnapshotCoordinator();
    const pending = coordinator.waitFor("run-1", "world-1", 2, 1000);

    await vi.advanceTimersByTimeAsync(1000);
    expect(await pending).toBeNull();
    expect(coordinator.resolve("run-1", snapshot("world-1", 2))).toBe(false);
  });

  it("matches the right waiter when a run has several pending worlds", async () => {
    const coordinator = new SnapshotCoordinator();
    const first = coordinator.waitFor("run-1", "world-1", 1, 5000);
    const second = coordinator.waitFor("run-1", "world-2", 1, 5000);

    const secondSnap = snapshot("world-2", 1);
    expect(coordinator.resolve("run-1", secondSnap)).toBe(true);
    expect(await second).toEqual(secondSnap);

    const firstSnap = snapshot("world-1", 1);
    expect(coordinator.resolve("run-1", firstSnap)).toBe(true);
    expect(await first).toEqual(firstSnap);
  });

  it("times out one waiter without disturbing another on the same run", async () => {
    const coordinator = new SnapshotCoordinator();
    const expired = coordinator.waitFor("run-1", "world-1", 1, 1000);
    const alive = coordinator.waitFor("run-1", "world-2", 1, 5000);

    await vi.advanceTimersByTimeAsync(1000);
    expect(await expired).toBeNull();
    const snap = snapshot("world-2", 1);
    expect(coordinator.resolve("run-1", snap)).toBe(true);
    expect(await alive).toEqual(snap);
  });
});
