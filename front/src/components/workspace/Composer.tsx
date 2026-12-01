import { useEffect, useRef, useState } from "react";
import { AddIcon, CloseIcon, ImageIcon, SendIcon } from "../ui/icons";
import { fileToAttachment } from "../../services/attachmentService";
import type { ChatAttachment } from "../../types/chat";
import styles from "../../styles/Composer.module.css";

interface ComposerProps {
  draft: string;
  busy: boolean;
  running: boolean;
  onDraftChange: (draft: string) => void;
  onSubmit: (attachments: ChatAttachment[]) => void;
}

const IMAGE_ACCEPT = "image/png,image/jpeg,image/webp";
const MAX_ATTACHMENTS = 8;

export function Composer({ draft, busy, running, onDraftChange, onSubmit }: ComposerProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [reading, setReading] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const node = textareaRef.current;
    if (!node) return;
    node.style.height = "auto";
    node.style.height = `${Math.min(node.scrollHeight, 200)}px`;
  }, [draft]);

  const openPicker = (accept: string) => {
    setMenuOpen(false);
    const input = fileRef.current;
    if (!input) return;
    input.accept = accept;
    input.value = "";
    input.click();
  };

  const addFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setReading(true);
    try {
      const added = await Promise.all(Array.from(files).map(fileToAttachment));
      setAttachments((current) => [...current, ...added].slice(0, MAX_ATTACHMENTS));
    } finally {
      setReading(false);
    }
  };

  const removeAttachment = (id: string) => {
    setAttachments((current) => current.filter((attachment) => attachment.id !== id));
  };

  const ready = attachments.filter((attachment) => attachment.status === "ready");
  const disabled = busy || running || reading || (!draft.trim() && ready.length === 0);

  const submit = () => {
    if (disabled) return;
    setMenuOpen(false);
    setAttachments([]);
    onSubmit(ready);
  };

  return (
    <form
      className={styles.composer}
      aria-label="Escribir un mensaje"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && menuOpen) setMenuOpen(false);
      }}
    >
      <div className={styles.shell}>
        {attachments.length > 0 && (
          <div className={styles.attachments}>
            {attachments.map((attachment) => (
              <span
                key={attachment.id}
                className={attachment.status === "error" ? `${styles.chip} ${styles.chipError}` : styles.chip}
                title={attachment.status === "error" ? attachment.error : attachment.name}
              >
                {attachment.kind === "image" && attachment.previewUrl ? (
                  <img className={styles.chipImage} src={attachment.previewUrl} alt="" />
                ) : (
                  <ImageIcon size={14} />
                )}
                <span className={styles.chipName}>
                  {attachment.status === "error" ? attachment.error ?? attachment.name : attachment.name}
                </span>
                <button
                  type="button"
                  className={styles.chipRemove}
                  onClick={() => removeAttachment(attachment.id)}
                  aria-label={`Quitar ${attachment.name}`}
                  title="Quitar"
                >
                  <CloseIcon size={12} />
                </button>
              </span>
            ))}
          </div>
        )}

        <div className={styles.row}>
          <div className={styles.menuWrap}>
            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              className={styles.menuButton}
              aria-label="Adjuntar"
              title="Adjuntar"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
            >
              <AddIcon size={18} />
            </button>
            {menuOpen && (
              <div className={styles.menuPopup} role="menu">
                <button
                  type="button"
                  role="menuitem"
                  className={styles.menuItem}
                  onClick={() => openPicker(IMAGE_ACCEPT)}
                >
                  Adjuntar imagen
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.menuItem}
                  onClick={() => openPicker("")}
                >
                  Adjuntar archivo
                </button>
              </div>
            )}
          </div>

          <label className="sr-only" htmlFor="lesson-input">
            Mensaje
          </label>
          <textarea
            id="lesson-input"
            ref={textareaRef}
            className={styles.input}
            name="message"
            rows={1}
            autoComplete="off"
            spellCheck={false}
            placeholder="Escribe tu mensaje…"
            value={draft}
            onChange={(event) => onDraftChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
              event.preventDefault();
              submit();
            }}
          />

          <button
            type="submit"
            className={styles.send}
            disabled={disabled}
            aria-label="Enviar"
            title="Enviar"
          >
            {busy || running || reading ? <span className={styles.progress} aria-hidden="true" /> : <SendIcon size={18} />}
          </button>
        </div>

        <input
          ref={fileRef}
          type="file"
          multiple
          className={styles.fileInput}
          onChange={(event) => {
            void addFiles(event.target.files);
            event.target.value = "";
          }}
          tabIndex={-1}
          aria-hidden="true"
        />
      </div>
    </form>
  );
}
