import { beforeEach, describe, expect, it } from "vitest";
import { useAppStore } from "../src/store/useAppStore";

describe("app store", () => {
  beforeEach(() => useAppStore.getState().reset());

  it("keeps the anonymous session, run and world state", () => {
    const store = useAppStore.getState();
    store.setSession("session-1", "conv-1");
    store.setRun("run-1");
    store.setStatus("done");
    store.setRate(0.35);
    store.pushEvent({ type: "done", runId: "run-1", revision: 2 });

    const state = useAppStore.getState();
    expect(state.sessionId).toBe("session-1");
    expect(state.conversationId).toBe("conv-1");
    expect(state.runId).toBe("run-1");
    expect(state.status).toBe("done");
    expect(state.rate).toBe(0.35);
    expect(state.events).toHaveLength(1);
  });

  it("resets to a clean anonymous state", () => {
    useAppStore.getState().setSession("session-1", "conv-1");
    useAppStore.getState().reset();
    expect(useAppStore.getState().sessionId).toBeNull();
  });
});
