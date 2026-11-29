import { ArchiveIcon, SearchIcon } from "../../ui/icons";

interface LessonFiltersProps {
  query: string;
  showArchived: boolean;
  onQueryChange: (query: string) => void;
  onToggleArchived: () => void;
}

export function LessonFilters({
  query,
  showArchived,
  onQueryChange,
  onToggleArchived,
}: LessonFiltersProps) {
  return (
    <div className="lesson-tools">
      <div className="search-field">
        <SearchIcon size={17} />
        <input
          className="lesson-search"
          type="search"
          placeholder="Buscar lecciones…"
          aria-label="Buscar lecciones"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
        />
      </div>
      <button
        type="button"
        className="icon-button tool-button"
        aria-label={showArchived ? "Ocultar archivadas" : "Ver archivadas"}
        title={showArchived ? "Ocultar archivadas" : "Ver archivadas"}
        aria-pressed={showArchived}
        onClick={onToggleArchived}
      >
        <ArchiveIcon size={18} />
      </button>
    </div>
  );
}
