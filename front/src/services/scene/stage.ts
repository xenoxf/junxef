import type { World } from "@junxef/shared";

export interface StageInteraction {
  onSelect?: (id: string | null) => void;
  onMove?: (id: string, x: number, y: number) => void;
  onCamera?: (x: number, y: number, zoom: number) => void;
  onExplain?: (id: string) => void;
}

export interface Stage {
  readonly kind: "svg" | "pixi";
  readonly degraded?: boolean;
  mount(container: HTMLElement): void;
  render(world: World): void;
  clear(): void;
  play(): void;
  pause(): void;
  seek(timeMs: number): void;
  time(): number;
  duration(): number;
  isPlaying(): boolean;
  onTick(listener: (timeMs: number) => void): () => void;
  setRate(rate: number): void;
  setInteraction?(handlers: StageInteraction): void;
  clearSelection?(): void;
  capture(): Promise<string>;
  destroy(): void;
}
