import { AddIcon } from "../ui/icons";
import styles from "../../styles/NewLessonButton.module.css";

interface NewLessonButtonProps {
  onClick: () => void;
}

export function NewLessonButton({ onClick }: NewLessonButtonProps) {
  return (
    <button type="button" className={styles.newLesson} onClick={onClick}>
      <AddIcon size={18} />
      <span>Nueva lección</span>
    </button>
  );
}
