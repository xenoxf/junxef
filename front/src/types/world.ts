import type { World } from "@junxef/shared";

export type { World, WorldDelta, NarrationSegment, WordTiming, AudioEvent } from "@junxef/shared";

export interface SnapshotUpload {
  dataUrl: string;
  width: number;
  height: number;
  capturedAt: string;
  revision: number;
  runId?: string;
}

export interface ApplyDeltaResult {
  world: World;
}
