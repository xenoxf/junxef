import type { Renderer } from "@junxef/shared";
import type { Stage } from "./stage";
import { SvgStage } from "./svgStage";

export async function createStage(renderer: Renderer): Promise<Stage> {
  if (renderer === "pixi") {
    const { PixiStage } = await import("./pixiStage");
    return new PixiStage();
  }
  return new SvgStage();
}
