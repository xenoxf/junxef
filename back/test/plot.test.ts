import { describe, expect, it } from "vitest";
import { assertSafeExpression, plotFunction } from "../src/infrastructure/math/plot.adapter.js";

describe("plot.adapter", () => {
  it("muestrea una función y produce path + ejes", () => {
    const plot = plotFunction({ expression: "sin(x)", domain: [0, Math.PI * 2], samples: 50 });
    expect(plot.d.startsWith("M ")).toBe(true);
    expect(plot.d).toContain(" L ");
    expect(plot.points.length).toBeGreaterThan(40);
    expect(plot.xTicks.length).toBe(6);
    expect(plot.yTicks.length).toBe(6);
    expect(plot.range[0]).toBeLessThan(0);
    expect(plot.range[1]).toBeGreaterThan(0);
  });

  it("respeta un rango explícito", () => {
    const plot = plotFunction({ expression: "2*x", domain: [0, 1], range: [-2, 2], samples: 10 });
    expect(plot.range).toEqual([-2, 2]);
  });

  it("rechaza expresiones peligrosas", () => {
    expect(() => assertSafeExpression("process.exit(1)")).toThrow();
    expect(() => assertSafeExpression("constructor")).toThrow();
    expect(() => assertSafeExpression("x; alert(1)")).toThrow();
    expect(() => plotFunction({ expression: "unknownFn(x)", domain: [0, 1] })).toThrow();
  });

  it("rechaza dominios inválidos", () => {
    expect(() => plotFunction({ expression: "x", domain: [2, 1] })).toThrow();
  });
});
