import { useEffect, useRef } from "react";
import type { NarrationSegment } from "@junxef/shared";
import { activeNarrationIndex } from "../../services/narration/activeSegment";
import { CaptionIcon, CloseIcon } from "../ui/icons";
import type { TranscriptEntry } from "../../services/transcriptService";
import styles from "../../styles/ExplanationPanel.module.css";

interface ExplanationPanelProps {
  segments: NarrationSegment[];
  /** Text deltas arriving while the narration script is still being written. */
  liveEntries: TranscriptEntry[];
  playhead: number;
  playing: boolean;
  generating: boolean;
  onSeek: (ms: number) => void;
  onClose: () => void;
  timeLabel: (ms: number) => string;
}

/**
 * Floating text window driven by the same clock as the voice. The highlighted
 * fragment is the one being spoken; tapping a fragment seeks the lesson.
 */
export function ExplanationPanel({
  segments,
  liveEntries,
  playhead,
  playing,
  generating,
  onSeek,
  onClose,
  timeLabel,
}: ExplanationPanelProps) {
  const active = activeNarrationIndex(segments, playhead);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (active < 0 || !listRef.current) return;
    const node = listRef.current.querySelector<HTMLElement>(`[data-segment="${active}"]`);
    node?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [active]);

  const status = playing && active >= 0 ? "Hablando" : generating ? "Generando" : "Listo";
  const dotClass = [
    styles.dot,
    playing && active >= 0 ? styles.live : "",
    generating ? styles.busy : "",
  ].filter(Boolean).join(" ");

  return (
    <aside className={styles.panel} aria-label="Explicación en texto" data-testid="explanation-panel">
      <header className={styles.head}>
        <CaptionIcon size={15} className={styles.mark} />
        <strong className={styles.title}>Explicación</strong>
        <span className={dotClass} role="img" aria-label={status} />
        <button
          type="button"
          className={styles.close}
          onClick={onClose}
          aria-label="Cerrar explicación en texto"
          title="Cerrar"
        >
          <CloseIcon size={16} />
        </button>
      </header>

      {segments.length === 0 ? (
        liveEntries.length > 0 ? (
          <div className={styles.liveText}>
            {liveEntries.map((entry) => (
              <p key={entry.id}>
                <span className={styles.time}>{timeLabel(entry.t)}</span>
                {entry.text}
              </p>
            ))}
          </div>
        ) : (
          <div className={styles.empty}>
            <CaptionIcon size={30} />
            <span className="sr-only">{status}</span>
          </div>
        )
      ) : (
        <div className={styles.list} ref={listRef}>
          {segments.map((segment, index) => (
            <button
              key={segment.id}
              type="button"
              data-segment={index}
              data-testid="explanation-segment"
              className={[
                styles.segment,
                index === active ? styles.activeSegment : "",
                index < active ? styles.past : "",
              ].filter(Boolean).join(" ")}
              onClick={() => onSeek(segment.t)}
              aria-current={index === active ? "true" : undefined}
            >
              <span className={styles.time}>{timeLabel(segment.t)}</span>
              <span className={styles.text}>{segment.text}</span>
            </button>
          ))}
        </div>
      )}
    </aside>
  );
}
