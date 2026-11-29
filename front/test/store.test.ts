import { beforeEach, describe, expect, it } from "vitest";
import type { World } from "@junxef/shared";
import { hasActiveRun, useAppStore } from "../src/store/useAppStore";

const world = { id: "wld-1", revision: 1 } as unknown as World;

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
    expect(useAppStore.getState().runId).toBe("run-1");
    store.setStatus("done");
    store.setRate(0.35);
    store.pushEvent({ type: "done", runId: "run-1", revision: 2 });

    const state = useAppStore.getState();
    expect(state.user?.email).toBe("ana@example.com");
    expect(state.conversationId).toBe("conv-1");
    // A terminal status releases the run so a retry is not treated as active.
    expect(state.runId).toBeNull();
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

  it("descarta el cursor y todo el estado del run al cambiar de conversación", () => {
    // Regression: event ids are global. Reusing the cursor of lesson A when
    // opening lesson B filters out all of B's events and freezes the UI in
    // "Creando escena…".
    useAppStore.getState().setConversation("conv-a");
    useAppStore.getState().setEventCursor("event-42");
    useAppStore.getState().setRun("run-a");
    useAppStore.getState().setWorld(world);
    useAppStore.getState().setError("fallo anterior");
    useAppStore.getState().pushEvent({ type: "done", runId: "run-a", revision: 1 });

    useAppStore.getState().setConversation("conv-b");

    const state = useAppStore.getState();
    expect(state.conversationId).toBe("conv-b");
    expect(state.eventCursor).toBeUndefined();
    expect(state.runId).toBeNull();
    expect(state.status).toBe("idle");
    expect(state.world).toBeNull();
    expect(state.events).toEqual([]);
    expect(state.error).toBeNull();
  });

  it("hasActiveRun bloquea reintentos duplicados pero no los reintentos tras un error", () => {
    expect(hasActiveRun("idle", null)).toBe(false);
    expect(hasActiveRun("error", null)).toBe(false);
    expect(hasActiveRun("starting", null)).toBe(true);
    expect(hasActiveRun("running", "run-1")).toBe(true);

    useAppStore.getState().setRun("run-1");
    expect(hasActiveRun(useAppStore.getState().status, useAppStore.getState().runId)).toBe(true);

    useAppStore.getState().setError("LLM_FAILED");
    expect(hasActiveRun(useAppStore.getState().status, useAppStore.getState().runId)).toBe(false);
  });
});
