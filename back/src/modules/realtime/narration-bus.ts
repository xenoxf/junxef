import { Injectable } from "@nestjs/common";
import type { WebSocket } from "ws";
import type { AudioEvent } from "@junxef/shared";

@Injectable()
export class NarrationBus {
  private readonly sockets = new Map<string, Set<WebSocket>>();

  register(runId: string, socket: WebSocket): void {
    const set = this.sockets.get(runId) ?? new Set<WebSocket>();
    set.add(socket);
    this.sockets.set(runId, set);
  }

  unregister(socket: WebSocket): void {
    for (const set of this.sockets.values()) set.delete(socket);
  }

  broadcast(runId: string, event: AudioEvent): void {
    const payload = JSON.stringify(event);
    for (const socket of this.sockets.get(runId) ?? []) {
      if (socket.readyState === 1) socket.send(payload);
    }
  }

  listeners(runId: string): number {
    return this.sockets.get(runId)?.size ?? 0;
  }
}
