import { Inject, Optional } from "@nestjs/common";
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from "@nestjs/websockets";
import type { IncomingMessage } from "node:http";
import type { Server, WebSocket } from "ws";
import { GUEST_COOKIE, SESSION_COOKIE } from "@junxef/shared";
import { CACHE_PORT, type CachePort } from "../../domain/ports";
import { AuthService } from "../auth/auth.service";
import { NarrationBus } from "./narration-bus";

@WebSocketGateway({ path: "/ws/narration", cors: { origin: process.env.CORS_ORIGIN ?? "http://localhost:5173", credentials: true } })
export class NarrationGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer() server: Server | undefined;

  /** Owner id derived from the handshake cookies, never from client payload. */
  private readonly owners = new WeakMap<WebSocket, string | null>();

  constructor(
    private readonly bus: NarrationBus,
    @Inject(CACHE_PORT) private readonly cache: CachePort,
    @Optional() private readonly auth?: AuthService,
  ) {}

  async handleConnection(socket: WebSocket, request?: IncomingMessage): Promise<void> {
    if (this.auth) {
      const cookies = new Map<string, string>();
      for (const pair of (request?.headers?.cookie ?? "").split(";")) {
        const index = pair.indexOf("=");
        if (index > 0) cookies.set(pair.slice(0, index).trim(), pair.slice(index + 1).trim());
      }
      const sessionId = cookies.get(SESSION_COOKIE);
      const session = sessionId ? await this.auth.validateSession(sessionId) : null;
      const guestId = cookies.get(GUEST_COOKIE);
      const owner = session?.userId ?? (guestId && (await this.auth.validateGuest(guestId)) ? guestId : null);
      this.owners.set(socket, owner);
    }
    socket.send(JSON.stringify({ type: "welcome" }));
  }

  handleDisconnect(socket: WebSocket): void {
    this.owners.delete(socket);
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
      if (this.auth) {
        const owner = this.owners.get(socket);
        if (!owner) return { event: "error", data: { code: "UNAUTHORIZED" } };
        if (claim.userId !== owner) return { event: "error", data: { code: "FORBIDDEN" } };
      }
      // The token stays valid until expiry so a client that drops mid-run can
      // resubscribe. Ownership is checked against the handshake cookie on every
      // subscribe, so a leaked token cannot be used from another account.
      this.bus.register(claim.runId, socket);
      return { event: "subscribed", data: { runId: claim.runId } };
    } catch {
      return { event: "error", data: { code: "INVALID_TOKEN" } };
    }
  }
}
