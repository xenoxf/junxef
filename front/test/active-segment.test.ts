import { describe, expect, it } from "vitest";
import type { NarrationSegment } from "@junxef/shared";
import { activeNarrationIndex } from "../src/services/narration/activeSegment";

const segment = (id: string, t: number, text: string, durationMs?: number): NarrationSegment =>
  ({ id, text, t, ...(durationMs === undefined ? {} : { durationMs }), status: "done" }) as NarrationSegment;

describe("segmento de narración activo", () => {
  const segments = [segment("a", 0, "Primera parte", 2000), segment("b", 2000, "Segunda parte", 3000)];

  it("elige el segmento según el reloj de la lección", () => {
    expect(activeNarrationIndex(segments, 0)).toBe(0);
    expect(activeNarrationIndex(segments, 1999)).toBe(0);
    expect(activeNarrationIndex(segments, 2000)).toBe(1);
    expect(activeNarrationIndex(segments, 4999)).toBe(1);
  });

  it("no activa nada antes del primero ni después del último", () => {
    expect(activeNarrationIndex(segments, -1)).toBe(-1);
    expect(activeNarrationIndex(segments, 5000)).toBe(-1);
    expect(activeNarrationIndex([], 100)).toBe(-1);
  });

  it("usa la duración estimada cuando el segmento no trae durationMs", () => {
    const onlyEstimated = [segment("x", 1000, "una dos tres cuatro cinco")];
    expect(activeNarrationIndex(onlyEstimated, 1200)).toBe(0);
    expect(activeNarrationIndex(onlyEstimated, 9000)).toBe(-1);
  });
});
