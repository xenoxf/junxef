import { useMemo } from "react";
import type { Conversation } from "../../types/conversation";
import { groupLessons } from "./lesson-groups";
import { LessonRow } from "./LessonRow";
import type { LessonActions } from "./types";
import styles from "../../styles/LessonList.module.css";

interface LessonListProps {
  conversations: Conversation[];
  activeId: string | null;
  actions: LessonActions;
}

export function LessonList({ conversations, activeId, actions }: LessonListProps) {
  const groups = useMemo(() => groupLessons(conversations), [conversations]);

  return (
    <nav className={styles.list} aria-label="Historial" data-testid="lesson-list">
      {groups.length === 0 ? (
        <p className={styles.empty}>Tus lecciones aparecerán aquí.</p>
      ) : (
        groups.map((group) => {
          const headingId = `group-${group.label.toLowerCase().replace(/\s+/g, "-")}`;
          return (
            <section className={styles.group} key={group.label} aria-labelledby={headingId}>
              <h3 id={headingId} className="sr-only">{group.label}</h3>
              <span className={styles.groupTitle} aria-hidden="true">{group.label}</span>
              {group.lessons.map((conversation) => (
                <LessonRow
                  key={conversation.id}
                  conversation={conversation}
                  active={conversation.id === activeId}
                  actions={actions}
                />
              ))}
            </section>
          );
        })
      )}
    </nav>
  );
}
