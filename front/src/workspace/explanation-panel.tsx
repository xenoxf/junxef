import { useEffect, useRef } from "react";
import type { NarrationSegment } from "@junxef/shared";
import { activeNarrationIndex } from "../narration/active-segment";
import { CaptionIcon, CloseIcon } from "../ui/icons";
import type { TranscriptEntry } from "./transcript";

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

  return (
    <aside className="explanation-panel" aria-label="Explicación en texto">
      <header className="explanation-head">
        <CaptionIcon size={15} className="explanation-mark" />
        <strong>Explicación</strong>
        <span
          className={`explanation-dot${playing && active >= 0 ? " is-live" : ""}${generating ? " is-busy" : ""}`}
          role="img"
          aria-label={status}
        />
        <button
          type="button"
          className="explanation-close"
          onClick={onClose}
          aria-label="Cerrar explicación en texto"
          title="Cerrar"
        >
          <CloseIcon size={16} />
        </button>
      </header>

      {segments.length === 0 ? (
        liveEntries.length > 0 ? (
          <div className="explanation-live">
            {liveEntries.map((entry) => (
              <p key={entry.id}>
                <span className="explanation-time">{timeLabel(entry.t)}</span>
                {entry.text}
              </p>
            ))}
          </div>
        ) : (
          <div className="explanation-empty">
            <CaptionIcon size={30} />
            <span className="sr-only">{status}</span>
          </div>
        )
      ) : (
        <div className="explanation-list" ref={listRef}>
          {segments.map((segment, index) => (
            <button
              key={segment.id}
              type="button"
              data-segment={index}
              className={[
                "explanation-segment",
                index === active ? "is-active" : "",
                index < active ? "is-past" : "",
              ].filter(Boolean).join(" ")}
              onClick={() => onSeek(segment.t)}
              aria-current={index === active ? "true" : undefined}
            >
              <span className="explanation-time">{timeLabel(segment.t)}</span>
              <span className="explanation-text">{segment.text}</span>
            </button>
          ))}
        </div>
      )}
    </aside>
  );
}
