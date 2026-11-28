import { describe, expect, it } from "vitest";
import { estimateWordTimings } from "../src/infrastructure/tts/piper.adapter.js";

describe("Piper word timings", () => {
  it("divide el texto en palabras con intervalos ordenados", () => {
    const timings = estimateWordTimings("Hola mundo, esto es una prueba.", 2000);
    expect(timings).toHaveLength(6);
    expect(timings[0]?.word).toBe("Hola");
    expect(timings[0]?.startMs).toBe(0);
    expect(timings.at(-1)?.endMs).toBeLessThanOrEqual(2000);
    for (let index = 1; index < timings.length; index++) {
      expect(timings[index]!.startMs).toBeGreaterThanOrEqual(timings[index - 1]!.endMs);
    }
  });

  it("devuelve vacío sin duración", () => {
    expect(estimateWordTimings("hola", 0)).toEqual([]);
  });
});
