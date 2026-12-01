import styles from "../../styles/EmptyState.module.css";

export function EmptyState() {
  return (
    <section className={styles.empty} aria-labelledby="empty-state-title">
      <h2 id="empty-state-title" className={styles.title}>¿Qué quieres?</h2>
    </section>
  );
}
