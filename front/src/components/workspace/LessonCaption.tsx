import type { NarrationSegment, World } from "@junxef/shared";
import { activeNarrationIndex } from "../../services/narration/activeSegment";
import type { WordData } from "../../types/narration";
import styles from "../../styles/LessonCaption.module.css";

interface LessonCaptionProps {
  /** Live caption from the voice scheduler; used until the world has the segment. */
  caption: string;
  world: World | null;
  wordData: WordData | null;
  playhead: number;
}

export function LessonCaption({ caption, world, wordData, playhead }: LessonCaptionProps) {
  const segments: NarrationSegment[] = world?.narration ?? [];
  const index = activeNarrationIndex(segments, playhead);
  const segment = index >= 0 ? segments[index] : null;
  // The authoritative text is the narration segment, so subtitles also work
  // when replaying (or reopening) a lesson without a live voice stream.
  const text = segment?.text ?? caption;
  if (!text) return null;

  let timings = wordData && wordData.text === text ? wordData.timings : null;
  let startMs = wordData && wordData.text === text ? wordData.startMs : 0;
  if (!timings && segment?.wordTimings?.length) {
    timings = segment.wordTimings;
    startMs = segment.t;
  }

  const activeWord = timings
    ? timings.findIndex(
        (timing) => playhead >= startMs + timing.startMs && playhead < startMs + timing.endMs,
      )
    : -1;

  return (
    <p className={styles.caption} aria-live="polite" data-testid="caption">
      {timings
        ? timings.map((timing, wordIndex) => (
            <span
              key={`${timing.word}-${wordIndex}`}
              className={wordIndex === activeWord ? styles.wordActive : undefined}
            >
              {timing.word}{" "}
            </span>
          ))
        : text}
    </p>
  );
}
