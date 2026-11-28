import type { World } from "@junxef/shared";

export interface Stage {
  readonly kind: "svg" | "pixi";
  mount(container: HTMLElement): void;
  render(world: World): void;
  clear(): void;
  /** Playback clock shared by animations, camera and narration. */
  play(): void;
  pause(): void;
  seek(timeMs: number): void;
  time(): number;
  duration(): number;
  isPlaying(): boolean;
  onTick(listener: (timeMs: number) => void): () => void;
  setRate(rate: number): void;
  capture(): Promise<string>;
  destroy(): void;
}
