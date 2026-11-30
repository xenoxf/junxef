import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { PauseIcon, PlayIcon, RepeatIcon } from "../ui/icons";
import styles from "../../styles/LessonPlayer.module.css";

interface LessonPlayerProps {
  playing: boolean;
  playhead: number;
  duration: number;
  onToggle: () => void;
  onRepeat: () => void;
  onSeek: (time: number) => void;
  timeLabel: (ms: number) => string;
}

export function LessonPlayer({
  playing,
  playhead,
  duration,
  onToggle,
  onRepeat,
  onSeek,
  timeLabel,
}: LessonPlayerProps) {
  const max = Math.max(1, Math.round(duration));

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    // Native controls inside already handle their own keys; only shortcuts
    // aimed at the player itself are handled here.
    if (event.target !== event.currentTarget) return;
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      onToggle();
    } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      const step = event.key === "ArrowRight" ? 5000 : -5000;
      onSeek(Math.min(duration, Math.max(0, playhead + step)));
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      onSeek(event.key === "Home" ? 0 : duration);
    }
  };

  return (
    <div
      className={styles.player}
      role="group"
      tabIndex={0}
      aria-label="Reproducción de la lección. Espacio para reproducir o pausar, flechas para avanzar o retroceder"
      aria-keyshortcuts="Space Enter ArrowLeft ArrowRight Home End"
      onKeyDown={handleKeyDown}
      data-testid="lesson-player"
    >
      <button
        type="button"
        className={styles.button}
        onClick={onToggle}
        aria-label={playing ? "Pausar lección" : "Reproducir lección"}
        title={playing ? "Pausar" : "Reproducir"}
      >
        {playing ? <PauseIcon size={18} /> : <PlayIcon size={18} />}
      </button>
      <input
        type="range"
        className={styles.range}
        min={0}
        max={max}
        step={100}
        value={Math.min(Math.round(playhead), max)}
        onChange={(event) => onSeek(Number(event.target.value))}
        aria-label="Posición de la lección"
        aria-valuetext={`${timeLabel(playhead)} de ${timeLabel(duration)}`}
      />
      <button
        type="button"
        className={styles.button}
        onClick={onRepeat}
        aria-label="Repetir la explicación desde aquí"
        title="Repetir desde aquí"
      >
        <RepeatIcon size={17} />
      </button>
      <span className={styles.time}>{timeLabel(playhead)} / {timeLabel(duration)}</span>
    </div>
  );
}
