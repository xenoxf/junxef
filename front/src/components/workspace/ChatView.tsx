import { useEffect, useRef } from "react";
import { Markdown } from "./Markdown";
import { AnimatedExplanationCard } from "./AnimatedExplanationCard";
import { ImageIcon } from "../ui/icons";
import type { ChatAttachment, ChatMessage, LessonRef } from "../../types/chat";
import styles from "../../styles/ChatView.module.css";

interface ChatViewProps {
  messages: ChatMessage[];
  busy: boolean;
  onOpenLesson: (lesson: LessonRef) => void;
}

export function ChatView({ messages, busy, onOpenLesson }: ChatViewProps) {
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = listRef.current;
    if (!node) return;
    node.scrollTop = node.scrollHeight;
  }, [messages, busy]);

  return (
    <div className={styles.chat} data-testid="chat-view">
      <div className={styles.list} ref={listRef}>
        {messages.length === 0 && !busy && (
          <section className={styles.empty} aria-labelledby="chat-empty-title">
            <h2 id="chat-empty-title" className={styles.emptyTitle}>Habla con el profesor</h2>
            <p className={styles.emptyText}>
              Pregunta lo que quieras en Markdown. Adjunta imágenes o archivos. Si pides que te expliquen
              un tema, aparecerá una tarjeta para abrir la <strong>explicación animada</strong>.
            </p>
          </section>
        )}

        {messages.map((message) => (
          <article
            key={message.id}
            className={message.role === "user" ? `${styles.message} ${styles.user}` : `${styles.message} ${styles.assistant}`}
            data-testid={`chat-message-${message.role}`}
          >
            <div className={styles.role}>{message.role === "user" ? "Tú" : "Profesor"}</div>
            {message.role === "user" ? (
              <div className={styles.userBody}>
                {message.markdown ? <p className={styles.userText}>{message.markdown}</p> : null}
                {message.attachments && message.attachments.length > 0 && (
                  <div className={styles.attachments}>
                    {message.attachments.map((attachment) => (
                      <AttachmentChip key={attachment.id} attachment={attachment} />
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className={styles.assistantBody}>
                <Markdown>{message.markdown}</Markdown>
                {message.lesson && <AnimatedExplanationCard lesson={message.lesson} onOpen={onOpenLesson} />}
              </div>
            )}
          </article>
        ))}

        {busy && (
          <article className={`${styles.message} ${styles.assistant}`} data-testid="chat-message-loading">
            <div className={styles.role}>Profesor</div>
            <div className={styles.typing} aria-label="Escribiendo">
              <span /><span /><span />
            </div>
          </article>
        )}
      </div>
    </div>
  );
}

function AttachmentChip({ attachment }: { attachment: ChatAttachment }) {
  if (attachment.kind === "image" && (attachment.previewUrl || attachment.imageDataUrl)) {
    return (
      <span className={styles.attachmentImage}>
        <img src={attachment.previewUrl ?? attachment.imageDataUrl} alt={attachment.name} />
      </span>
    );
  }
  return (
    <span className={styles.attachmentFile}>
      <ImageIcon size={14} />
      <span className={styles.attachmentName}>{attachment.name}</span>
    </span>
  );
}
