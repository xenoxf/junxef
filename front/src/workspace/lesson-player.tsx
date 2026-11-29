import { PauseIcon, PlayIcon, RepeatIcon } from "../ui/icons";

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

  return (
    <div className="lesson-player" role="group" aria-label="Reproducción de la lección">
      <button
        type="button"
        className="player-button"
        onClick={onToggle}
        aria-label={playing ? "Pausar lección" : "Reproducir lección"}
        title={playing ? "Pausar" : "Reproducir"}
      >
        {playing ? <PauseIcon size={18} /> : <PlayIcon size={18} />}
      </button>
      <input
        type="range"
        className="player-range"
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
        className="player-button"
        onClick={onRepeat}
        aria-label="Repetir la explicación desde aquí"
        title="Repetir desde aquí"
      >
        <RepeatIcon size={17} />
      </button>
      <span className="player-time">{timeLabel(playhead)} / {timeLabel(duration)}</span>
    </div>
  );
}
