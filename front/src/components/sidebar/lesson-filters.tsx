import { SearchIcon } from "../../ui/icons";

interface LessonFiltersProps {
  query: string;
  onQueryChange: (query: string) => void;
}

export function LessonFilters({ query, onQueryChange }: LessonFiltersProps) {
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
    </div>
  );
}
