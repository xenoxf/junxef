import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { subscribeToEvents } from "../src/services/streamService";
import { NarrationSocket } from "../src/services/narrationSocketService";

class FakeEventSource {
  static instances: FakeEventSource[] = [];
  onopen: (() => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  private listeners = new Map<string, Array<(event: unknown) => void>>();
  closed = false;

  constructor(readonly url: string) {
    FakeEventSource.instances.push(this);
  }

  addEventListener(type: string, listener: (event: unknown) => void): void {
    const current = this.listeners.get(type) ?? [];
    this.listeners.set(type, [...current, listener]);
  }

  emit(type: string, data: unknown, id = "1"): void {
    for (const listener of this.listeners.get(type) ?? []) {
      listener({ data: JSON.stringify(data), lastEventId: id });
    }
  }

  close(): void {
    this.closed = true;
  }

  static latest(): FakeEventSource {
    const instance = this.instances.at(-1);
    if (!instance) throw new Error("No EventSource created");
    return instance;
  }
}

class FakeWebSocket {
  static instances: FakeWebSocket[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((message: { data: string }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  onclose: (() => void) | null = null;
  sent: string[] = [];
  closed = false;

  constructor(readonly url: string) {
    FakeWebSocket.instances.push(this);
  }

  send(data: string): void {
    this.sent.push(data);
  }

  close(): void {
    this.closed = true;
  }

  emit(payload: unknown): void {
    this.onmessage?.({ data: JSON.stringify(payload) });
  }

  drop(): void {
    this.onclose?.();
  }

  static latest(): FakeWebSocket {
    const instance = this.instances.at(-1);
    if (!instance) throw new Error("No WebSocket created");
    return instance;
  }
}

describe("subscribeToEvents", () => {
  beforeEach(() => {
    FakeEventSource.instances = [];
    vi.stubGlobal("EventSource", FakeEventSource);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("no sustituye el error del agente por un error de red al cerrarse el stream", () => {
    const onEvent = vi.fn();
    const onError = vi.fn();
    subscribeToEvents("conv-1", { onEvent, onError });
    const source = FakeEventSource.latest();

    source.emit("error", {
      type: "error",
      runId: "run-1",
      code: "LLM_FAILED",
      message: "429 Rate limit exceeded",
      retryable: true,
    });
    source.onerror?.(new Event("error"));

    expect(onEvent).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
    expect(source.closed).toBe(true);
  });

  it("informa de un corte real una sola vez hasta que se reconecta", () => {
    const onOpen = vi.fn();
    const onError = vi.fn();
    subscribeToEvents("conv-1", { onEvent: vi.fn(), onError, onOpen });
    const source = FakeEventSource.latest();

    source.onerror?.(new Event("error"));
    source.onerror?.(new Event("error"));
    expect(onError).toHaveBeenCalledTimes(1);
    expect(source.closed).toBe(false);

    source.onopen?.();
    source.onerror?.(new Event("error"));
    expect(onError).toHaveBeenCalledTimes(2);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("cierra el stream tras un done sin notificar un error de red", () => {
    const onEvent = vi.fn();
    const onError = vi.fn();
    subscribeToEvents("conv-1", { onEvent, onError });
    const source = FakeEventSource.latest();

    source.emit("done", { type: "done", runId: "run-1", revision: 2 }, "7");
    source.onerror?.(new Event("error"));

    expect(onEvent).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
    expect(source.closed).toBe(true);
  });
});

describe("NarrationSocket", () => {
  beforeEach(() => {
    FakeWebSocket.instances = [];
    vi.stubGlobal("WebSocket", FakeWebSocket);
    vi.stubGlobal("window", { location: { protocol: "http:", host: "localhost" } });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("entrega los eventos de audio y notifica el rechazo de la suscripción", () => {
    const onEvent = vi.fn();
    const onError = vi.fn();
    const socket = new NarrationSocket();
    socket.connect("token-1", onEvent, onError);
    const ws = FakeWebSocket.latest();

    ws.onopen?.();
    expect(JSON.parse(ws.sent[0] ?? "{}")).toEqual({
      event: "subscribe",
      data: { token: "token-1" },
    });

    ws.emit({ event: "subscribed", data: { runId: "run-1" } });
    ws.emit({ type: "audio.chunk", segmentId: "seg-1", index: 0, data: "AA==" });
    expect(onEvent).toHaveBeenCalledWith({
      type: "audio.chunk", segmentId: "seg-1", index: 0, data: "AA==",
    });

    ws.emit({ event: "error", data: { code: "INVALID_TOKEN" } });
    expect(onError).toHaveBeenCalledTimes(1);
    expect(String(onError.mock.calls[0]?.[0])).toContain("INVALID_TOKEN");
    expect(ws.closed).toBe(true);
  });

  it("reconecta con backoff exponencial acotado y deja de intentarlo", () => {
    vi.useFakeTimers();
    const onError = vi.fn();
    const socket = new NarrationSocket();
    socket.connect("token-1", vi.fn(), onError);

    // Conexión inicial + 3 reintentos (300, 600 y 1200 ms).
    for (const wait of [300, 600, 1200]) {
      FakeWebSocket.latest().drop();
      vi.advanceTimersByTime(wait);
    }
    expect(FakeWebSocket.instances).toHaveLength(4);

    FakeWebSocket.latest().drop();
    vi.advanceTimersByTime(5000);
    expect(FakeWebSocket.instances).toHaveLength(4);
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it("reanuda la suscripción con el mismo token tras perder el socket", () => {
    vi.useFakeTimers();
    const onError = vi.fn();
    const socket = new NarrationSocket();
    socket.connect("token-1", vi.fn(), onError);
    const ws = FakeWebSocket.latest();

    ws.onopen?.();
    ws.emit({ event: "subscribed", data: { runId: "run-1" } });

    // El token sigue vigente hasta expirar: reconecta con presupuesto fresco.
    for (const wait of [300, 600, 1200]) {
      FakeWebSocket.latest().drop();
      vi.advanceTimersByTime(wait);
    }
    expect(FakeWebSocket.instances).toHaveLength(4);

    FakeWebSocket.latest().drop();
    vi.advanceTimersByTime(5000);
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it("el cleanup cancela los reintentos pendientes", () => {
    vi.useFakeTimers();
    const onError = vi.fn();
    const socket = new NarrationSocket();
    const close = socket.connect("token-1", vi.fn(), onError);

    FakeWebSocket.latest().drop();
    close();
    vi.advanceTimersByTime(5000);

    expect(FakeWebSocket.instances).toHaveLength(1);
    expect(onError).not.toHaveBeenCalled();
  });
});
