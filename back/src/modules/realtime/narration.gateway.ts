import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from "@nestjs/websockets";
import type { Server, WebSocket } from "ws";
import { NarrationBus } from "./narration-bus";

@WebSocketGateway({ path: "/ws/narration", cors: { origin: "*" } })
export class NarrationGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer() server: Server | undefined;

  constructor(private readonly bus: NarrationBus) {}

  handleConnection(socket: WebSocket): void {
    socket.send(JSON.stringify({ type: "welcome" }));
  }

  handleDisconnect(socket: WebSocket): void {
    this.bus.unregister(socket);
  }

  @SubscribeMessage("subscribe")
  subscribe(socket: WebSocket, payload: { runId?: string }): { event: string; data: unknown } {
    const runId = payload?.runId;
    if (!runId) return { event: "error", data: { code: "MISSING_RUN_ID" } };
    this.bus.register(runId, socket);
    return { event: "subscribed", data: { runId } };
  }
}
