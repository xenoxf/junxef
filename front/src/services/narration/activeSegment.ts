import { narrationEndMs, type NarrationSegment } from "@junxef/shared";

/**
 * Segment currently being explained, using the same lesson clock as the voice
 * and the stage. Kept here so subtitles and the floating text panel can never
 * disagree with the audio scheduler about what is being said.
 */
export function activeNarrationIndex(segments: NarrationSegment[], playheadMs: number): number {
  let found = -1;
  for (let index = 0; index < segments.length; index++) {
    const segment = segments[index];
    if (!segment) continue;
    if (playheadMs >= segment.t && playheadMs < narrationEndMs(segment)) {
      const prior = found >= 0 ? segments[found] : undefined;
      if (!prior || segment.t > prior.t) found = index;
    }
  }
  return found;
}
