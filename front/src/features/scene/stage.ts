import type { World } from "@junxef/shared";

export interface Stage {
  readonly kind: "svg" | "pixi";
  mount(container: HTMLElement): void;
  render(world: World): void;
  setRate(rate: number): void;
  capture(): Promise<string>;
  destroy(): void;
}
