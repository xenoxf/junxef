import { describe, expect, it } from "vitest";
import { useAppStore } from "../src/store/useAppStore";

describe("estado del run al fallar", () => {
  it("setError deja el estado running y no se reabre al limpiar el mensaje", () => {
    useAppStore.getState().setRun("run-1");
    expect(useAppStore.getState().status).toBe("running");

    useAppStore.getState().setError("429 Rate limit exceeded");
    expect(useAppStore.getState().status).toBe("error");

    useAppStore.getState().setError(null);
    expect(useAppStore.getState().status).toBe("error");
    expect(useAppStore.getState().error).toBe(null);
  });
});
