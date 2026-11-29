import { useMemo } from "react";
import type { Conversation } from "../../api/client";
import { groupLessons } from "./lesson-groups";
import { LessonRow } from "./lesson-row";
import type { LessonActions } from "./types";

interface LessonListProps {
  conversations: Conversation[];
  activeId: string | null;
  actions: LessonActions;
}

export function LessonList({ conversations, activeId, actions }: LessonListProps) {
  const groups = useMemo(() => groupLessons(conversations), [conversations]);

  return (
    <nav className="lesson-list" aria-label="Historial">
      {groups.length === 0 ? (
        <p className="sidebar-empty">Tus lecciones aparecerán aquí.</p>
      ) : (
        groups.map((group) => {
          const headingId = `group-${group.label.toLowerCase().replace(/\s+/g, "-")}`;
          return (
            <section className="lesson-group" key={group.label} aria-labelledby={headingId}>
              <h3 id={headingId} className="sr-only">{group.label}</h3>
              <span className="lesson-group-title" aria-hidden="true">{group.label}</span>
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
