import type { Conversation, User } from "../../api/client";
import { LessonFilters } from "./lesson-filters";
import { LessonList } from "./lesson-list";
import { NewLessonButton } from "./new-lesson-button";
import { SidebarAccount } from "./sidebar-account";
import { SidebarBrand } from "./sidebar-brand";
import type { LessonActions } from "./types";

interface SidebarProps {
  open: boolean;
  conversations: Conversation[];
  activeId: string | null;
  query: string;
  showArchived: boolean;
  user: User | null;
  guest: boolean;
  actions: LessonActions;
  onClose: () => void;
  onNewLesson: () => void;
  onQueryChange: (query: string) => void;
  onToggleArchived: () => void;
  onLogin: () => void;
  onLogout: () => void;
}

export function Sidebar({
  open,
  conversations,
  activeId,
  query,
  showArchived,
  user,
  guest,
  actions,
  onClose,
  onNewLesson,
  onQueryChange,
  onToggleArchived,
  onLogin,
  onLogout,
}: SidebarProps) {
  return (
    <aside className="sidebar" aria-label="Lecciones" inert={!open}>
      <SidebarBrand onClose={onClose} />
      <NewLessonButton onClick={onNewLesson} />
      <LessonFilters
        query={query}
        showArchived={showArchived}
        onQueryChange={onQueryChange}
        onToggleArchived={onToggleArchived}
      />
      <LessonList conversations={conversations} activeId={activeId} actions={actions} />
      <SidebarAccount user={user} guest={guest} onLogin={onLogin} onLogout={onLogout} />
    </aside>
  );
}
