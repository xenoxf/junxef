/** Everything a lesson row can ask the application to do. */
export interface LessonActions {
  onOpen: (id: string) => void;
  onRename: (id: string) => void;
  onArchive: (id: string, archived: boolean) => void;
  onDelete: (id: string) => void;
}
