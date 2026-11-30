import { PlayIcon, SparklesIcon } from "../ui/icons";
import type { LessonRef } from "../../types/chat";
import styles from "../../styles/AnimatedExplanationCard.module.css";

interface AnimatedExplanationCardProps {
  lesson: LessonRef;
  onOpen: (lesson: LessonRef) => void;
}

export function AnimatedExplanationCard({ lesson, onOpen }: AnimatedExplanationCardProps) {
  return (
    <button
      type="button"
      className={styles.card}
      onClick={() => onOpen(lesson)}
      data-testid="animated-explanation-card"
      aria-label={`Abrir explicación animada: ${lesson.title}`}
    >
      <span className={styles.thumb} aria-hidden="true">
        <span className={styles.playBadge}>
          <PlayIcon size={18} />
        </span>
        <span className={styles.particle} />
      </span>
      <span className={styles.body}>
        <span className={styles.tag}>
          <SparklesIcon size={13} />
          Explicación animada
        </span>
        <span className={styles.title}>{lesson.title}</span>
        <span className={styles.hint}>Toca para entrar en modo tablero</span>
      </span>
      <span className={styles.arrow} aria-hidden="true">→</span>
    </button>
  );
}
