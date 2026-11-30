import { afterEach, describe, expect, it, vi } from "vitest";
import type { World } from "@junxef/shared";
import { getWorld } from "../src/services/worldService";

const makeWorld = (revision: number): World => ({
  revision,
  entities: {},
  narration: [],
  timeline: { durationMs: 0 },
} as unknown as World);

const stubConversation = (world: World | null): void => {
  vi.stubGlobal("fetch", vi.fn(async () => ({
    ok: true,
    status: 200,
    json: async () => ({ conversation: { id: "conv-1" }, world }),
  })));
};

afterEach(() => vi.unstubAllGlobals());

describe("carga del mundo de una conversación", () => {
  it("un chat nuevo sin contenido no se carga como lección con historial", async () => {
    stubConversation(makeWorld(0));
    expect(await getWorld("conv-1")).toBeNull();
  });

  it("una lección con contenido conserva su mundo", async () => {
    const world = makeWorld(3);
    stubConversation(world);
    expect(await getWorld("conv-1")).toBe(world);
  });
});
