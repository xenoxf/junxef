import type { RealtimeEvent } from "@junxef/shared";

export interface TranscriptEntry {
  id: string;
  t: number;
  text: string;
}

/** The last few spoken/written beats, in arrival order. */
export function toTranscript(events: RealtimeEvent[], limit = 6): TranscriptEntry[] {
  return events
    .flatMap((event): TranscriptEntry[] => {
      if (event.type === "narration") {
        return [{ id: event.segment.id, t: event.segment.t, text: event.segment.text }];
      }
      if (event.type === "text" && event.delta) {
        return [{ id: `${event.runId}-${event.delta.slice(0, 12)}`, t: 0, text: event.delta }];
      }
      return [];
    })
    .slice(-limit);
}
