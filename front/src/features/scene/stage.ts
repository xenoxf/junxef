import type { World } from "@junxef/shared";

export interface StageInteraction {
  onSelect?: (id: string | null) => void;
  onMove?: (id: string, x: number, y: number) => void;
  onCamera?: (x: number, y: number, zoom: number) => void;
  onExplain?: (id: string) => void;
}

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
  /** Optional user interaction with scene objects (SVG stage). */
  setInteraction?(handlers: StageInteraction): void;
  clearSelection?(): void;
  capture(): Promise<string>;
  destroy(): void;
}
