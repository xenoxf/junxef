import { beforeEach, describe, expect, it } from "vitest";
import { useAppStore } from "../src/store/useAppStore";

describe("app store", () => {
  beforeEach(() => useAppStore.getState().reset());

  it("keeps the authenticated user, run and world state", () => {
    const store = useAppStore.getState();
    store.setUser({
      id: "usr-1",
      email: "ana@example.com",
      createdAt: "2026-01-01T00:00:00.000Z",
      emailVerified: false,
    });
    store.setConversation("conv-1");
    store.setRun("run-1");
    store.setStatus("done");
    store.setRate(0.35);
    store.pushEvent({ type: "done", runId: "run-1", revision: 2 });

    const state = useAppStore.getState();
    expect(state.user?.email).toBe("ana@example.com");
    expect(state.conversationId).toBe("conv-1");
    expect(state.runId).toBe("run-1");
    expect(state.status).toBe("done");
    expect(state.rate).toBe(0.35);
    expect(state.events).toHaveLength(1);
  });

  it("resets to a clean state on logout", () => {
    useAppStore.getState().setUser({
      id: "usr-1", email: "a@b.com", createdAt: "2026-01-01T00:00:00.000Z", emailVerified: false,
    });
    useAppStore.getState().reset();
    expect(useAppStore.getState().user).toBeNull();
  });
});
