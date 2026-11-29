import { AddIcon } from "../../ui/icons";

interface NewLessonButtonProps {
  onClick: () => void;
}

export function NewLessonButton({ onClick }: NewLessonButtonProps) {
  return (
    <button type="button" className="new-lesson" onClick={onClick}>
      <AddIcon size={18} />
      <span>Nueva lección</span>
    </button>
  );
}
