import { useCallback, useRef, useState } from "react";
import { chatService } from "../services/chatService";
import { toErrorMessage } from "../services/handleErrorService";
import { logError } from "../services/logService";
import { notifyError } from "../lib/notify";
import type { ChatAttachment, ChatMessage } from "../types/chat";

interface UseChatOptions {
  ensureConversation: () => Promise<string>;
}

function newId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
}

export function useChat({ ensureConversation }: UseChatOptions) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const send = useCallback(
    async (text: string, attachments: ChatAttachment[], imageDataUrls: string[]) => {
      const trimmed = text.trim();
      const readyAttachments = attachments.filter((attachment) => attachment.status === "ready");
      const hasContent = trimmed.length > 0 || readyAttachments.length > 0 || imageDataUrls.length > 0;
      if (!hasContent || busyRef.current) return;
      const userMessage: ChatMessage = {
        id: newId("msg"),
        role: "user",
        markdown: trimmed,
        attachments: readyAttachments,
        createdAt: new Date().toISOString(),
      };
      setMessages((current) => [...current, userMessage]);
      busyRef.current = true;
      setBusy(true);
      try {
        const conversationId = await ensureConversation();
        const response = await chatService.send(conversationId, {
          text: trimmed.length > 0 ? trimmed : "[Adjunto]",
          imageDataUrls,
        });
        const assistantMessage: ChatMessage = {
          id: newId("msg"),
          role: "assistant",
          markdown: response.markdown,
          lesson: response.lesson ?? null,
          createdAt: new Date().toISOString(),
        };
        setMessages((current) => [...current, assistantMessage]);
      } catch (cause) {
        const message = toErrorMessage(cause);
        logError("chat", "falló la respuesta del chat", cause);
        notifyError("No se pudo responder", { description: message });
        setMessages((current) => [
          ...current,
          {
            id: newId("msg"),
            role: "assistant",
            markdown: `No pude responder ahora. ${message}`,
            lesson: null,
            createdAt: new Date().toISOString(),
          },
        ]);
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [ensureConversation],
  );

  const reset = useCallback(() => setMessages([]), []);

  return { messages, busy, send, reset };
}
