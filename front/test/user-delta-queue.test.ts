import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { World } from "@junxef/shared";
import { UserDeltaQueue } from "../src/services/userDeltaService";
import { useAppStore } from "../src/store/useAppStore";

const worldAt = (revision: number) =>
  ({ id: "w_test", revision, entities: {}, viewport: { width: 100, height: 100 } }) as unknown as World;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const revisionOf = (init: RequestInit): number =>
  (JSON.parse(init.body as string) as { revision: number }).revision;

describe("cola de deltas del usuario", () => {
  beforeEach(() => {
    vi.stubGlobal("document", { cookie: "" });
    useAppStore.getState().reset();
    useAppStore.getState().setConversation("conv_1");
    useAppStore.getState().setWorld(worldAt(0));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("agrupa un ráfaga de eventos y envía revisiones consecutivas", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) =>
      json({ world: worldAt(revisionOf(init)) }, 201),
    );
    vi.stubGlobal("fetch", fetchMock);
    const onError = vi.fn();
    const queue = new UserDeltaQueue();

    queue.enqueue([{ op: "camera.set", x: 1, y: 1, zoom: 1 }], onError);
    queue.enqueue([{ op: "camera.set", x: 2, y: 2, zoom: 2 }], onError);
    await vi.advanceTimersByTimeAsync(200);

    expect(fetchMock).toHaveBeenCalledTimes(1); // 20 eventos → 1 petición
    expect(revisionOf(fetchMock.mock.calls[0]?.[1] as RequestInit)).toBe(1);
    expect((JSON.parse((fetchMock.mock.calls[0]?.[1] as RequestInit).body as string) as { ops: unknown[] }).ops).toHaveLength(1);

    queue.enqueue([{ op: "camera.set", x: 3, y: 3, zoom: 3 }], onError);
    await vi.advanceTimersByTimeAsync(200);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(revisionOf(fetchMock.mock.calls[1]?.[1] as RequestInit)).toBe(2);
    expect(onError).not.toHaveBeenCalled();
  });

  it("ante un 409 real recarga el mundo y reintenta con la revisión correcta", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
      if (init.method === "GET" || url.includes("/conversations/")) {
        return json({ conversation: { id: "conv_1" }, world: worldAt(1) });
      }
      if (revisionOf(init) === 1) return json({ message: "Revision conflict: expected 2, got 1" }, 409);
      return json({ world: worldAt(2) }, 201);
    });
    vi.stubGlobal("fetch", fetchMock);
    const onError = vi.fn();

    new UserDeltaQueue().enqueue([{ op: "camera.set", x: 5, y: 5, zoom: 1 }], onError);
    await vi.advanceTimersByTimeAsync(300);

    expect(fetchMock).toHaveBeenCalledTimes(3); // POST 409 → GET → POST
    expect(revisionOf(fetchMock.mock.calls[2]?.[1] as RequestInit)).toBe(2);
    expect(onError).not.toHaveBeenCalled();
  });

  it("descarta los deltas pendientes al cerrar la conversación", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) =>
      json({ world: worldAt(revisionOf(init)) }, 201),
    );
    vi.stubGlobal("fetch", fetchMock);
    const queue = new UserDeltaQueue();

    queue.enqueue([{ op: "camera.set", x: 1, y: 1, zoom: 1 }], vi.fn());
    queue.clear();
    await vi.advanceTimersByTimeAsync(300);

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
