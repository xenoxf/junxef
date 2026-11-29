import type { WordTiming } from "@junxef/shared";

interface WordData {
  timings: WordTiming[];
  text: string;
  startMs: number;
}

interface LessonCaptionProps {
  caption: string;
  wordData: WordData | null;
  playhead: number;
}

export function LessonCaption({ caption, wordData, playhead }: LessonCaptionProps) {
  if (!caption) return null;

  const karaoke = wordData && wordData.text === caption;
  const activeWord = karaoke
    ? wordData.timings.findIndex(
        (timing) =>
          playhead >= wordData.startMs + timing.startMs &&
          playhead < wordData.startMs + timing.endMs,
      )
    : -1;

  return (
    <p className="space-caption" aria-live="polite">
      {karaoke
        ? wordData.timings.map((timing, index) => (
            <span key={`${timing.word}-${index}`} className={index === activeWord ? "word-active" : undefined}>
              {timing.word}{" "}
            </span>
          ))
        : caption}
    </p>
  );
}
