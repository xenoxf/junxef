import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { subscribeToEvents } from "../src/api/client";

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
    subscribeToEvents("conv-1", onEvent, onError);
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
    subscribeToEvents("conv-1", vi.fn(), onError, undefined, onOpen);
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
});
