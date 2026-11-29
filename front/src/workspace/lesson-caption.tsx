import { type NarrationSegment, type WordTiming, type World } from "@junxef/shared";
import { activeNarrationIndex } from "../narration/active-segment";

interface WordData {
  timings: WordTiming[];
  text: string;
  startMs: number;
}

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

  let timings: WordTiming[] | null = null;
  let startMs = 0;
  if (wordData && wordData.text === text) {
    timings = wordData.timings;
    startMs = wordData.startMs;
  } else if (segment?.wordTimings?.length) {
    timings = segment.wordTimings;
    startMs = segment.t;
  }

  const activeWord = timings
    ? timings.findIndex(
        (timing) => playhead >= startMs + timing.startMs && playhead < startMs + timing.endMs,
      )
    : -1;

  return (
    <p className="space-caption" aria-live="polite">
      {timings
        ? timings.map((timing, wordIndex) => (
            <span
              key={`${timing.word}-${wordIndex}`}
              className={wordIndex === activeWord ? "word-active" : undefined}
            >
              {timing.word}{" "}
            </span>
          ))
        : text}
    </p>
  );
}
