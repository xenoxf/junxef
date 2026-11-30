import type { WordTiming } from "@junxef/shared";

/** Word-level karaoke data produced by the narration scheduler. */
export interface WordData {
  timings: WordTiming[];
  text: string;
  startMs: number;
}
