import type { Renderer } from "@junxef/shared";
import type { Stage } from "./stage";
import { SvgStage } from "./svg-stage";
import { PixiStage } from "./pixi-stage";

export function createStage(renderer: Renderer): Stage {
  return renderer === "pixi" ? new PixiStage() : new SvgStage();
}
