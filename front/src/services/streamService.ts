import { API_PREFIX } from "./constants";
import { log, logDev, logError } from "./logService";
import type { RealtimeEvent, StreamHandlers, Unsubscribe } from "../types/events";

const STREAM_EVENT_TYPES = [
  "run.started", "step", "world_delta", "text", "narration", "agent_thought",
  "snapshot.request", "error", "done",
] as const;

/**
 * Subscribes to the lesson's Server-Sent Events stream.
 * Deduplicates ids and treats terminal events as authoritative: EventSource
 * fires `error` when the server closes after `done`/`error`, which must not
 * replace the real agent error with a generic network message.
 */
export function subscribeToEvents(
  conversationId: string,
  {
    onEvent,
    onError,
    after,
    onOpen,
  }: StreamHandlers,
): Unsubscribe {
  const cursor = after ? `?after=${encodeURIComponent(after)}` : "";
  log("sse", `conectando a stream de ${conversationId} desde ${after ?? "0"}`);
  const source = new EventSource(`${API_PREFIX}/conversations/${conversationId}/stream${cursor}`, {
    withCredentials: true,
  });
  const seen = new Set<string>();
  let terminal = false;
  let reported = false;

  source.onopen = () => {
    log("sse", `stream abierto · ${conversationId}`);
    reported = false;
    onOpen?.();
  };

  const handler = (message: MessageEvent<string>) => {
    const id = message.lastEventId;
    if (id && seen.has(id)) {
      log("sse", `evento duplicado ${id} descartado`);
      return;
    }
    if (id) seen.add(id);
    try {
      const event = JSON.parse(message.data) as RealtimeEvent;
      logDev("sse", `evento ${event.type}`, event);
      if (event.type === "error" || event.type === "done") terminal = true;
      onEvent(event, id);
    } catch (cause) {
      logError("sse", "trama malformada descartada", cause);
    }
  };

  for (const type of STREAM_EVENT_TYPES) {
    source.addEventListener(type, handler as EventListener);
  }

  source.onerror = (cause) => {
    if (terminal) {
      log("sse", "stream cerrado tras evento terminal");
      source.close();
      return;
    }
    if (reported) return;
    reported = true;
    logError("sse", "conexión perdida o rechazada", cause);
    onError?.(new Error("Se perdió la conexión con el stream de la lección."));
  };

  return () => {
    log("sse", `cerrando stream de ${conversationId}`);
    source.close();
  };
}
