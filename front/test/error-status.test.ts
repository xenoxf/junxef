import { beforeEach, describe, expect, it } from "vitest";
import type { World } from "@junxef/shared";
import { useAppStore } from "../src/store/useAppStore";

const world = { id: "wld-1", revision: 1 } as unknown as World;

describe("estado del run al fallar", () => {
  beforeEach(() => useAppStore.getState().reset());

  it("setError saca el estado de running y al limpiar el mensaje restaura idle", () => {
    useAppStore.getState().setRun("run-1");
    expect(useAppStore.getState().status).toBe("running");

    useAppStore.getState().setError("429 Rate limit exceeded");
    expect(useAppStore.getState().status).toBe("error");
    expect(useAppStore.getState().runId).toBeNull();

    useAppStore.getState().setError(null);
    expect(useAppStore.getState().status).toBe("idle");
    expect(useAppStore.getState().error).toBeNull();
  });

  it("setError(null) restaura done cuando la lección ya tiene mundo", () => {
    useAppStore.getState().setRun("run-1");
    useAppStore.getState().setWorld(world);
    useAppStore.getState().setError("falló el agente");
    useAppStore.getState().setError(null);

    expect(useAppStore.getState().status).toBe("done");
    expect(useAppStore.getState().error).toBeNull();
  });

  it("setError(null) sin error previo no altera un run en curso", () => {
    useAppStore.getState().setRun("run-1");
    useAppStore.getState().setError(null);

    expect(useAppStore.getState().status).toBe("running");
    expect(useAppStore.getState().runId).toBe("run-1");
  });

  it("un estado terminal libera el runId para permitir un reintento", () => {
    useAppStore.getState().setRun("run-1");
    useAppStore.getState().setStatus("done");
    expect(useAppStore.getState().runId).toBeNull();
    expect(useAppStore.getState().status).toBe("done");
  });
});
