import type { User } from "../../types/auth";
import type { Conversation } from "../../types/conversation";
import { LessonFilters } from "./LessonFilters";
import { LessonList } from "./LessonList";
import { NewLessonButton } from "./NewLessonButton";
import { SidebarAccount } from "./SidebarAccount";
import { SidebarBrand } from "./SidebarBrand";
import type { LessonActions } from "./types";
import styles from "../../styles/Sidebar.module.css";

interface SidebarProps {
  open: boolean;
  conversations: Conversation[];
  activeId: string | null;
  query: string;
  user: User | null;
  guest: boolean;
  actions: LessonActions;
  onClose: () => void;
  onNewLesson: () => void;
  onQueryChange: (query: string) => void;
  onLogin: () => void;
  onLogout: () => void;
}

export function Sidebar({
  open,
  conversations,
  activeId,
  query,
  user,
  guest,
  actions,
  onClose,
  onNewLesson,
  onQueryChange,
  onLogin,
  onLogout,
}: SidebarProps) {
  return (
    <aside className={styles.sidebar} aria-label="Lecciones" inert={!open} data-testid="sidebar">
      <SidebarBrand onClose={onClose} />
      <NewLessonButton onClick={onNewLesson} />
      <LessonFilters query={query} onQueryChange={onQueryChange} />
      <LessonList conversations={conversations} activeId={activeId} actions={actions} />
      <SidebarAccount user={user} guest={guest} onLogin={onLogin} onLogout={onLogout} />
    </aside>
  );
}
