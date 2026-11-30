import type { WordTiming } from "@junxef/shared";

export interface WordData {
  timings: WordTiming[];
  text: string;
  startMs: number;
}
