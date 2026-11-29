import type { TranscriptEntry } from "./transcript";

interface LessonTranscriptProps {
  entries: TranscriptEntry[];
  timeLabel: (ms: number) => string;
}

export function LessonTranscript({ entries, timeLabel }: LessonTranscriptProps) {
  if (entries.length === 0) return null;

  return (
    <ol className="lesson-transcript" aria-label="Transcripción de la lección">
      {entries.map((entry) => (
        <li key={entry.id}>
          <span className="transcript-time">{timeLabel(entry.t)}</span>
          <span>{entry.text}</span>
        </li>
      ))}
    </ol>
  );
}
