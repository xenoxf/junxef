import { Inject } from "@nestjs/common";
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from "@nestjs/websockets";
import type { Server, WebSocket } from "ws";
import { CACHE_PORT, type CachePort } from "../../domain/ports";
import { NarrationBus } from "./narration-bus";

@WebSocketGateway({ path: "/ws/narration", cors: { origin: process.env.CORS_ORIGIN ?? "http://localhost:5173", credentials: true } })
export class NarrationGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer() server: Server | undefined;

  constructor(
    private readonly bus: NarrationBus,
    @Inject(CACHE_PORT) private readonly cache: CachePort,
  ) {}

  handleConnection(socket: WebSocket): void {
    socket.send(JSON.stringify({ type: "welcome" }));
  }

  handleDisconnect(socket: WebSocket): void {
    this.bus.unregister(socket);
  }

  @SubscribeMessage("subscribe")
  async subscribe(socket: WebSocket, payload: { token?: string }): Promise<{ event: string; data: unknown }> {
    if (!payload?.token) return { event: "error", data: { code: "MISSING_TOKEN" } };
    const raw = await this.cache.get(`stream-token:${payload.token}`);
    if (!raw) return { event: "error", data: { code: "INVALID_TOKEN" } };
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return { event: "error", data: { code: "INVALID_TOKEN" } };
      const claim = parsed as Record<string, unknown>;
      if (
        typeof claim.runId !== "string" ||
        claim.runId.length === 0 ||
        typeof claim.expiresAt !== "number" ||
        !Number.isFinite(claim.expiresAt)
      ) {
        return { event: "error", data: { code: "INVALID_TOKEN" } };
      }
      if (claim.expiresAt <= Date.now()) return { event: "error", data: { code: "EXPIRED_TOKEN" } };
      // One-time token: a leaked token cannot eavesdrop for the whole TTL.
      await this.cache.del(`stream-token:${payload.token}`);
      this.bus.register(claim.runId, socket);
      return { event: "subscribed", data: { runId: claim.runId } };
    } catch {
      return { event: "error", data: { code: "INVALID_TOKEN" } };
    }
  }
}
