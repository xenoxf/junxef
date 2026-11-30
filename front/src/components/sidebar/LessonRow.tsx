import type { Conversation } from "../../types/conversation";
import { ArchiveIcon, PencilIcon, RestoreIcon, TrashIcon } from "../ui/icons";
import type { LessonActions } from "./types";
import styles from "../../styles/LessonRow.module.css";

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
  const itemClass = active ? `${styles.item} ${styles.itemActive}` : styles.item;

  return (
    <div className={active ? `${styles.row} ${styles.active}` : styles.row}>
      <button
        type="button"
        className={itemClass}
        onClick={() => actions.onOpen(conversation.id)}
        aria-current={active ? "page" : undefined}
      >
        <span className={styles.title}>{title}</span>
        {preview && <span className={styles.preview}>{preview}</span>}
      </button>
      <button
        type="button"
        className={styles.action}
        aria-label="Renombrar lección"
        title="Renombrar"
        onClick={() => actions.onRename(conversation.id)}
      >
        <PencilIcon size={15} />
      </button>
      <button
        type="button"
        className={styles.action}
        aria-label={conversation.archived ? "Restaurar lección" : "Archivar lección"}
        title={conversation.archived ? "Restaurar" : "Archivar"}
        onClick={() => actions.onArchive(conversation.id, !conversation.archived)}
      >
        {conversation.archived ? <RestoreIcon size={15} /> : <ArchiveIcon size={15} />}
      </button>
      <button
        type="button"
        className={`${styles.action} ${styles.danger}`}
        aria-label="Eliminar lección"
        title="Eliminar"
        onClick={() => actions.onDelete(conversation.id)}
      >
        <TrashIcon size={15} />
      </button>
    </div>
  );
}
