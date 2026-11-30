import { SendIcon, SpeedIcon } from "../ui/icons";
import styles from "../../styles/Composer.module.css";

interface ComposerProps {
  draft: string;
  rate: number;
  busy: boolean;
  running: boolean;
  hasWorld: boolean;
  onDraftChange: (draft: string) => void;
  onSubmit: () => void;
  onCycleRate: () => void;
}

export function Composer({
  draft,
  rate,
  busy,
  running,
  hasWorld,
  onDraftChange,
  onSubmit,
  onCycleRate,
}: ComposerProps) {
  return (
    <form
      className={hasWorld ? styles.composer : `${styles.composer} ${styles.empty}`}
      aria-label="Pedir una lección"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <button
        type="button"
        className={styles.rate}
        onClick={onCycleRate}
        aria-label={`Velocidad ${rate}×, cambiar`}
        title={`Velocidad ${rate}× · cambiar`}
      >
        <SpeedIcon size={17} />
      </button>
      <label className="sr-only" htmlFor="lesson-input">Mensaje</label>
      <input
        id="lesson-input"
        className={styles.input}
        name="message"
        autoComplete="off"
        spellCheck={false}
        placeholder="¿Qué quieres aprender hoy?…"
        value={draft}
        onChange={(event) => onDraftChange(event.target.value)}
      />
      <button
        type="submit"
        className={styles.send}
        disabled={busy || running || !draft.trim()}
        aria-label="Enviar"
        title="Enviar"
      >
        {busy || running ? <span className={styles.progress} aria-hidden="true" /> : <SendIcon size={18} />}
      </button>
    </form>
  );
}
