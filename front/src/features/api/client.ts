import type { AudioEvent, RealtimeEvent, World } from "@junxef/shared";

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
  userId: string;
  worldId: string;
  createdAt: string;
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

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const method = (init?.method ?? "GET").toUpperCase();
  const headers = new Headers(init?.headers);
  headers.set("Content-Type", "application/json");
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    headers.set("x-csrf-token", readCsrf());
  }
  const response = await fetch(`${API}${path}`, {
    ...init,
    method,
    headers,
    credentials: "include",
  });
  if (!response.ok) {
    let message = `${response.status}`;
    try {
      const body = (await response.json()) as { message?: string };
      message = Array.isArray(body.message) ? body.message.join(", ") : body.message ?? message;
    } catch {
      // ignore
    }
    throw new Error(message);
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
  list: () => request<Conversation[]>("/conversations"),
  create: (title?: string) =>
    request<Conversation>("/conversations", { method: "POST", body: JSON.stringify({ title }) }),
  get: (id: string) => request<{ conversation: Conversation; world: World | null }>(`/conversations/${id}`),
  send: (id: string, text: string) =>
    request<{ runId: string; streamToken: string }>(`/conversations/${id}/messages`, {
      method: "POST",
      body: JSON.stringify({ text }),
    }),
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
  snapshot: { dataUrl: string; width: number; height: number; capturedAt: string },
): Promise<void> {
  await request(`/worlds/${worldId}/snapshot`, {
    method: "POST",
    body: JSON.stringify(snapshot),
  });
}

export function subscribeToEvents(
  conversationId: string,
  onEvent: (event: RealtimeEvent) => void,
  onError?: (error: Error) => void,
): () => void {
  const source = new EventSource(`${API}/conversations/${conversationId}/stream`, {
    withCredentials: true,
  });
  const handler = (message: MessageEvent<string>) => {
    try {
      onEvent(JSON.parse(message.data) as RealtimeEvent);
    } catch {
      // ignore malformed frames
    }
  };
  for (const type of [
    "run.started", "step", "world_delta", "text", "narration", "agent_thought", "error", "done",
  ]) {
    source.addEventListener(type, handler as EventListener);
  }
  source.onerror = () => onError?.(new Error("SSE connection lost"));
  return () => source.close();
}

export class NarrationSocket {
  private socket: WebSocket | null = null;

  connect(token: string, onEvent: (event: AudioEvent) => void): () => void {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    this.socket = new WebSocket(`${protocol}//${window.location.host}/ws/narration`);
    this.socket.onopen = () => this.socket?.send(JSON.stringify({ type: "subscribe", token }));
    this.socket.onmessage = (message) => {
      try {
        const data = JSON.parse(String(message.data)) as AudioEvent;
        if ("type" in data) onEvent(data);
      } catch {
        // ignore
      }
    };
    return () => this.socket?.close();
  }

  disconnect(): void {
    this.socket?.close();
  }
}
