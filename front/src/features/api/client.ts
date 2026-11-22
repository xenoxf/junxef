import type { AudioEvent, RealtimeEvent, World } from "@junxef/shared";

const API = "/api/v1";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  if (!response.ok) throw new Error(`${response.status} ${await response.text()}`);
  return (await response.json()) as T;
}

export async function createSession(): Promise<{ id: string }> {
  return request("/sessions", { method: "POST", body: "{}" });
}

export async function createConversation(
  sessionId: string,
  title?: string,
): Promise<{ id: string; worldId: string }> {
  return request("/conversations", {
    method: "POST",
    body: JSON.stringify({ sessionId, title }),
  });
}

export async function sendMessage(
  conversationId: string,
  text: string,
): Promise<{ runId: string }> {
  return request(`/conversations/${conversationId}/messages`, {
    method: "POST",
    body: JSON.stringify({ text }),
  });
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

export async function getWorld(conversationId: string): Promise<World | null> {
  const data = await request<{ world: World | null }>(`/conversations/${conversationId}`);
  return data.world;
}

export function subscribeToEvents(
  conversationId: string,
  onEvent: (event: RealtimeEvent) => void,
  onError?: (error: Error) => void,
): () => void {
  const source = new EventSource(`${API}/conversations/${conversationId}/stream`);
  const handler = (message: MessageEvent<string>) => {
    try {
      onEvent(JSON.parse(message.data) as RealtimeEvent);
    } catch {
      // ignore malformed frames
    }
  };
  for (const type of [
    "run.started",
    "step",
    "world_delta",
    "text",
    "narration",
    "agent_thought",
    "error",
    "done",
  ]) {
    source.addEventListener(type, handler as EventListener);
  }
  source.onerror = () => onError?.(new Error("SSE connection lost"));
  return () => source.close();
}

export class NarrationSocket {
  private socket: WebSocket | null = null;

  connect(runId: string, onEvent: (event: AudioEvent) => void): () => void {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    this.socket = new WebSocket(`${protocol}//${window.location.host}/ws/narration`);
    this.socket.onopen = () => {
      this.socket?.send(JSON.stringify({ type: "subscribe", runId }));
    };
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
}
