import { describe, expect, it } from "vitest";
import { DEFAULT_SCENE_BACKGROUND } from "@junxef/shared";
import { sceneBackground } from "../src/services/scene/sceneBackground";

describe("fondo claro de la escena", () => {
  it("reemplaza el fondo oscuro por el papel", () => {
    expect(sceneBackground("#0b1220")).toBe(DEFAULT_SCENE_BACKGROUND);
    expect(sceneBackground("#000")).toBe(DEFAULT_SCENE_BACKGROUND);
  });

  it("respeta fondos claros y usa papel si no hay valor", () => {
    expect(sceneBackground("#fdf6e3")).toBe("#fdf6e3");
    expect(sceneBackground(undefined)).toBe(DEFAULT_SCENE_BACKGROUND);
  });
});
