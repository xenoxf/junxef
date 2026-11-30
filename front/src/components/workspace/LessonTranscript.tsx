import type { TranscriptEntry } from "../../services/transcriptService";
import styles from "../../styles/LessonTranscript.module.css";

interface LessonTranscriptProps {
  entries: TranscriptEntry[];
  timeLabel: (ms: number) => string;
}

export function LessonTranscript({ entries, timeLabel }: LessonTranscriptProps) {
  if (entries.length === 0) return null;

  return (
    <ol className={styles.list} aria-label="Transcripción de la lección">
      {entries.map((entry) => (
        <li key={entry.id}>
          <span className={styles.time}>{timeLabel(entry.t)}</span>
          <span>{entry.text}</span>
        </li>
      ))}
    </ol>
  );
}
