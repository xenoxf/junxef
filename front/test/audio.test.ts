import { describe, expect, it } from "vitest";
import { timingsFromBoundaries } from "../src/features/narration/audio-scheduler";

describe("karaoke word timings", () => {
  it("convierte los eventos onboundary de Web Speech en intervalos por palabra", () => {
    const timings = timingsFromBoundaries("Hola mundo, otra vez", [
      { charIndex: 0, atMs: 100 },
      { charIndex: 5, atMs: 420 },
      { charIndex: 12, atMs: 700 },
      { charIndex: 17, atMs: 900 },
    ]);
    expect(timings.map((timing) => timing.word)).toEqual(["Hola", "mundo,", "otra", "vez"]);
    expect(timings[0]?.startMs).toBe(100);
    expect(timings[1]?.startMs).toBe(420);
    expect(timings[1]?.endMs).toBe(700);
  });

  it("rellena huecos cuando el navegador no emite límites", () => {
    const timings = timingsFromBoundaries("uno dos tres", [{ charIndex: 0, atMs: 50 }]);
    expect(timings).toHaveLength(3);
    expect(timings[1]?.startMs).toBeGreaterThanOrEqual(50);
  });
});
