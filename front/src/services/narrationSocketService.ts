import type { AudioEvent } from "@junxef/shared";
import { log, logDev, logError } from "./logService";

const RECONNECT_BASE_MS = 300;
const RECONNECT_MAX_ATTEMPTS = 3;

/**
 * Narration bus client. The token stays valid until expiry and is bound to the
 * authenticated user, so a dropped socket can resubscribe with bounded
 * exponential backoff. On definitive failure callers fall back to browser speech.
 */
export class NarrationSocket {
  private socket: WebSocket | null = null;
  private generation = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private closeActive: (() => void) | null = null;

  connect(
    token: string,
    onEvent: (event: AudioEvent) => void,
    onError?: (error: Error) => void,
  ): () => void {
    const generation = ++this.generation;
    this.closeActive?.();
    this.closeActive = null;
    let closed = false;
    let attempts = 0;
    let subscribed = false;
    let reported = false;
    let current: WebSocket | null = null;

    const alive = () => !closed && generation === this.generation;
    const clearRetry = () => {
      if (this.retryTimer !== null) {
        globalThis.clearTimeout(this.retryTimer);
        this.retryTimer = null;
      }
    };
    const report = (message: string, cause?: unknown) => {
      if (reported || !alive()) return;
      reported = true;
      logError("ws", message, cause);
      onError?.(new Error(message));
    };
    const closeSocket = () => {
      const ws = current;
      current = null;
      if (ws) {
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        ws.close();
      }
      if (this.socket === ws) this.socket = null;
    };

    const open = () => {
      if (!alive()) return;
      const location = typeof window === "undefined"
        ? { protocol: "http:", host: "localhost" }
        : window.location;
      const protocol = location.protocol === "https:" ? "wss:" : "ws:";
      log("ws", `conectando a /ws/narration (intento ${attempts + 1})`);
      const ws = new WebSocket(`${protocol}//${location.host}/ws/narration`);
      current = ws;
      this.socket = ws;
      ws.onopen = () => {
        if (!alive()) return;
        log("ws", "socket abierto · suscribiendo");
        // Nest's WsAdapter dispatches on { event, data }, not { type, ... }.
        ws.send(JSON.stringify({ event: "subscribe", data: { token } }));
      };
      ws.onmessage = (message) => {
        if (!alive()) return;
        try {
          const raw = JSON.parse(String(message.data)) as Record<string, unknown>;
          // Unwrap Nest's { event, data } envelope before reading the type.
          const body = raw.data && typeof raw.data === "object"
            ? raw.data as Record<string, unknown>
            : raw;
          const type = String(body.type ?? raw.event ?? "");
          logDev("ws", `evento ${type}`, body);
          if (!type || type === "welcome") return;
          if (type === "subscribed") {
            subscribed = true;
            attempts = 0;
            return;
          }
          if (type === "error") {
            const code = String(body.code ?? "SUBSCRIBE_FAILED");
            report(`El stream de narración rechazó la suscripción (${code}).`, body);
            closeSocket();
            return;
          }
          onEvent(body as AudioEvent);
        } catch (cause) {
          logError("ws", "trama malformada descartada", cause);
        }
      };
      ws.onerror = (cause) => {
        if (!alive()) return;
        logError("ws", "error de socket", cause);
      };
      ws.onclose = () => {
        if (!alive()) return;
        log("ws", "socket cerrado");
        if (current === ws) current = null;
        if (this.socket === ws) this.socket = null;
        if (subscribed) {
          subscribed = false;
          attempts = 0;
          log("ws", "socket caído tras suscripción; reintentando con el mismo token");
        }
        if (attempts >= RECONNECT_MAX_ATTEMPTS) {
          report("No se pudo conectar con la narración; se usará la voz del navegador.");
          return;
        }
        const wait = RECONNECT_BASE_MS * 2 ** attempts;
        attempts += 1;
        clearRetry();
        this.retryTimer = globalThis.setTimeout(() => {
          this.retryTimer = null;
          open();
        }, wait);
      };
    };

    const cleanup = () => {
      closed = true;
      clearRetry();
      closeSocket();
      if (generation === this.generation) this.generation += 1;
      if (this.closeActive === cleanup) this.closeActive = null;
      log("ws", "cerrando socket");
    };
    this.closeActive = cleanup;
    open();
    return cleanup;
  }

  disconnect(): void {
    // The cleanup registered by connect() also cancels any pending retry.
    this.closeActive?.();
    this.closeActive = null;
    const ws = this.socket;
    this.socket = null;
    ws?.close();
  }
}
