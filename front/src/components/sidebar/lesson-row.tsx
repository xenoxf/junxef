import type { Conversation } from "../../api/client";
import { ArchiveIcon, PencilIcon, RestoreIcon, TrashIcon } from "../../ui/icons";
import type { LessonActions } from "./types";

interface LessonRowProps {
  conversation: Conversation;
  active: boolean;
  actions: LessonActions;
}

export function LessonRow({ conversation, active, actions }: LessonRowProps) {
  const title = conversation.title ?? conversation.lastGoal ?? "Lección nueva";
  const preview = conversation.title && conversation.lastGoal && conversation.lastGoal !== conversation.title
    ? conversation.lastGoal
    : undefined;

  return (
    <div className={active ? "lesson-row is-active" : "lesson-row"}>
      <button
        type="button"
        className={active ? "lesson-item is-active" : "lesson-item"}
        onClick={() => actions.onOpen(conversation.id)}
        aria-current={active ? "page" : undefined}
      >
        <span className="lesson-title">{title}</span>
        {preview && <span className="lesson-preview">{preview}</span>}
      </button>
      <button
        type="button"
        className="row-action"
        aria-label="Renombrar lección"
        title="Renombrar"
        onClick={() => actions.onRename(conversation.id)}
      >
        <PencilIcon size={15} />
      </button>
      <button
        type="button"
        className="row-action"
        aria-label={conversation.archived ? "Restaurar lección" : "Archivar lección"}
        title={conversation.archived ? "Restaurar" : "Archivar"}
        onClick={() => actions.onArchive(conversation.id, !conversation.archived)}
      >
        {conversation.archived ? <RestoreIcon size={15} /> : <ArchiveIcon size={15} />}
      </button>
      <button
        type="button"
        className="row-action is-danger"
        aria-label="Eliminar lección"
        title="Eliminar"
        onClick={() => actions.onDelete(conversation.id)}
      >
        <TrashIcon size={15} />
      </button>
    </div>
  );
}
