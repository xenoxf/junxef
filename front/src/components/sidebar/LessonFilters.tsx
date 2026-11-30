import { SearchIcon } from "../ui/icons";
import styles from "../../styles/LessonFilters.module.css";

interface LessonFiltersProps {
  query: string;
  onQueryChange: (query: string) => void;
}

export function LessonFilters({ query, onQueryChange }: LessonFiltersProps) {
  return (
    <div className={styles.tools}>
      <div className={styles.searchField}>
        <SearchIcon size={17} />
        <input
          className={styles.search}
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
