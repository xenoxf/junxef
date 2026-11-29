import type { AudioEvent, RealtimeEvent, World, WorldDelta } from "@junxef/shared";
import { log, logDev, logError } from "../debug/log";

const API = "/api/v1";

export interface User {
  id: string;
  email: string;
  name?: string;
  createdAt: string;
  emailVerified: boolean;
}

export interface Conversation {
  id: string;
  sessionId?: string;
  userId: string;
  worldId: string;
  title?: string;
  archived?: boolean;
  createdAt: string;
  updatedAt?: string;
  lastGoal?: string;
}

export interface UserSession {
  id: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
  lastSeenAt: string;
  deviceLabel?: string;
}

const readCsrf = (): string => {
  const match = document.cookie.match(/(?:^|;\s*)junxef_csrf=([^;]+)/);
  return match?.[1] ?? "";
};

export const CONNECTION_ERROR_MESSAGE =
  "No se pudo conectar con el servidor. Comprueba que el backend esté en marcha.";

/** HTTP error with the status attached, so callers can react to 409/401. */
export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const method = (init?.method ?? "GET").toUpperCase();
  const headers = new Headers(init?.headers);
  headers.set("Content-Type", "application/json");
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    headers.set("x-csrf-token", readCsrf());
  }
  log("api", `${method} ${path} → enviando`);
  const started = performance.now();
  let response: Response;
  try {
    response = await fetch(`${API}${path}`, {
      ...init,
      method,
      headers,
      credentials: "include",
    });
  } catch (cause) {
    logError("api", `${method} ${path} → sin conexión`, cause);
    throw new Error(CONNECTION_ERROR_MESSAGE);
  }
  const elapsed = Math.round(performance.now() - started);
  log("api", `${method} ${path} → ${response.status} (${elapsed} ms)`);
  if (!response.ok) {
    let message = `${response.status}`;
    try {
      const body = (await response.json()) as { message?: string };
      message = Array.isArray(body.message) ? body.message.join(", ") : body.message ?? message;
    } catch {
      // ignore
    }
    const friendly = response.status >= 500
      ? `El servidor no responde (${response.status}). Comprueba que el backend esté en marcha.`
      : response.status === 401
        ? "Sesión no válida. Vuelve a entrar en tu cuenta."
        : message;
    logError("api", `${method} ${path} → ${friendly}`);
    throw new ApiError(response.status, friendly);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export const authApi = {
  guest: () => request<{ guestId: string }>("/auth/guest", { method: "POST", body: "{}" }),
  me: () => request<{ user: User }>("/auth/me"),
  register: (email: string, password: string, name?: string) =>
    request<{ user: User }>("/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, password, name }),
    }),
  login: (email: string, password: string) =>
    request<{ user: User }>("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) }),
  logout: () => request<{ ok: boolean }>("/auth/logout", { method: "POST", body: "{}" }),
  sessions: () => request<{ sessions: UserSession[] }>("/auth/sessions"),
  revokeSession: (id: string) =>
    request<{ ok: boolean }>(`/auth/sessions/${id}`, { method: "DELETE" }),
  requestReset: (email: string) =>
    request<{ devCode?: string }>("/auth/password-reset/request", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  confirmReset: (email: string, code: string, newPassword: string) =>
    request<{ ok: boolean }>("/auth/password-reset/confirm", {
      method: "POST",
      body: JSON.stringify({ email, code, newPassword }),
    }),
};

export const conversationsApi = {
  list: (query = "", includeArchived = false) =>
    request<Conversation[]>(`/conversations?query=${encodeURIComponent(query)}&archived=${includeArchived}`),
  create: (title?: string) =>
    request<Conversation>("/conversations", { method: "POST", body: JSON.stringify({ title }) }),
  get: (id: string) => request<{ conversation: Conversation; world: World | null }>(`/conversations/${id}`),
  send: (id: string, text: string) =>
    request<{ runId: string; streamToken: string }>(`/conversations/${id}/messages`, {
      method: "POST",
      body: JSON.stringify({ text }),
    }),
  rename: (id: string, title: string) =>
    request<Conversation>(`/conversations/${id}`, { method: "PATCH", body: JSON.stringify({ title }) }),
  setArchived: (id: string, archived: boolean) =>
    request<Conversation>(`/conversations/${id}`, { method: "PATCH", body: JSON.stringify({ archived }) }),
  remove: (id: string) => request<{ removed: boolean }>(`/conversations/${id}`, { method: "DELETE" }),
};

export const worldApi = {
  applyDelta: (worldId: string, delta: WorldDelta) =>
    request<{ world: World }>(`/worlds/${worldId}/deltas`, { method: "POST", body: JSON.stringify(delta) }),
};

export async function getWorld(conversationId: string): Promise<World | null> {
  const data = await conversationsApi.get(conversationId);
  return data.world;
}

export interface ComponentSummary {
  name: string;
  title: string;
  parts: string[];
}

export async function listComponents(): Promise<ComponentSummary[]> {
  return request<ComponentSummary[]>("/components?format=concise");
}

export async function uploadSnapshot(
  worldId: string,
  snapshot: {
    dataUrl: string;
    width: number;
    height: number;
    capturedAt: string;
    revision: number;
    runId?: string;
  },
): Promise<void> {
  await request(`/worlds/${worldId}/snapshot`, {
    method: "POST",
    body: JSON.stringify(snapshot),
  });
}

export function subscribeToEvents(
  conversationId: string,
  onEvent: (event: RealtimeEvent, eventId: string) => void,
  onError?: (error: Error) => void,
  after?: string,
  onOpen?: () => void,
): () => void {
  const cursor = after ? `?after=${encodeURIComponent(after)}` : "";
  log("sse", `conectando a stream de ${conversationId} desde ${after ?? "0"}`);
  const source = new EventSource(`${API}/conversations/${conversationId}/stream${cursor}`, {
    withCredentials: true,
  });
  const seen = new Set<string>();
  // A terminal event is authoritative: EventSource fires `error` as soon as
  // the server closes the connection, and that must not replace the real
  // agent error (e.g. LLM_FAILED) with a generic network message.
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
  for (const type of [
    "run.started", "step", "world_delta", "text", "narration", "agent_thought",
    "snapshot.request", "error", "done",
  ]) {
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

const RECONNECT_BASE_MS = 300;
const RECONNECT_MAX_ATTEMPTS = 3;

export class NarrationSocket {
  private socket: WebSocket | null = null;
  private generation = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private closeActive: (() => void) | null = null;

  /**
   * Connects to the narration bus. The token stays valid until expiry and is
   * bound to the authenticated user, so a dropped socket can resubscribe with
   * bounded exponential backoff. The optional callback lets callers surface a
   * definitive failure (AudioScheduler falls back to browser speech).
   */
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
          // A new transport is allowed as long as the run token has not
          // expired; give it a fresh retry budget before giving up on audio.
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
