import styles from "../../styles/EmptyState.module.css";

export function EmptyState() {
  return (
    <section className={styles.empty} aria-labelledby="empty-state-title">
      <h2 id="empty-state-title" className={styles.title}>¿Qué quieres aprender hoy?</h2>
      <p className={styles.text}>Elige un tema y te lo explico viendo.</p>
    </section>
  );
}
