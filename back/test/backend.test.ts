import { describe, expect, it } from "vitest";
import type { ConfigService } from "@nestjs/config";
import { HealthController } from "../src/modules/health/health.controller";
import { AuthService } from "../src/modules/auth/auth.service";
import { InMemoryCache } from "../src/infrastructure/redis/cache.adapter";
import { InMemoryDatabase } from "../src/infrastructure/postgres/database.adapter";

const config = {
  get: (key: string, fallback?: unknown) => key === "auth.devResetCode" ? true : fallback,
} as unknown as ConfigService;

const mailer = {
  configured: false,
  sendPasswordReset: async () => undefined,
} as never;

describe("health", () => {
  it("reports degraded when running without external services", async () => {
    const controller = new HealthController(new InMemoryDatabase(), new InMemoryCache());
    const result = await controller.health();
    expect(result.status).toBe("degraded");
    expect(result.services).toEqual({
      database: { kind: "memory", reachable: false },
      cache: { kind: "memory", reachable: false },
    });
  });
});

describe("authentication", () => {
  it("registers, logs in and keeps a server-side session", async () => {
    const auth = new AuthService(new InMemoryCache(), mailer, config);
    const registered = await auth.register("User@Example.com", "password-segura-123", "Ana");
    expect(registered.user.email).toBe("user@example.com");
    expect("passwordHash" in registered.user).toBe(false);
    expect(registered.session.id.length).toBeGreaterThanOrEqual(32);

    const session = await auth.validateSession(registered.session.id);
    expect(session?.userId).toBe(registered.user.id);
    expect((await auth.listSessions(registered.user.id))).toHaveLength(1);

    const loggedIn = await auth.login("user@example.com", "password-segura-123");
    expect(loggedIn.user.id).toBe(registered.user.id);

    await auth.revokeSession(registered.session.id);
    expect(await auth.validateSession(registered.session.id)).toBeNull();
  });

  it("rejects bad credentials without revealing whether the account exists", async () => {
    const auth = new AuthService(new InMemoryCache(), mailer, config);
    await expect(auth.login("nobody@example.com", "wrong")).rejects.toThrow("Credenciales inválidas");
    expect(await auth.requestPasswordReset("nobody@example.com")).toEqual({ devCode: expect.any(String) });
  });

  it("claims guest work when an account is created", async () => {
    const cache = new InMemoryCache();
    const auth = new AuthService(cache, mailer, config);
    const guest = await auth.createGuest();
    expect(await auth.validateGuest(guest.id)).not.toBeNull();

    await cache.set(`conversations:user:${guest.id}`, JSON.stringify(["conv-1"]));
    await cache.set(
      "conversation:conv-1",
      JSON.stringify({ id: "conv-1", userId: guest.id, worldId: "w-1", createdAt: "2026-01-01T00:00:00.000Z" }),
    );
    await cache.set("world-owner:w-1", guest.id);

    await auth.claimGuest(guest.id, "usr-new");

    const conversation = JSON.parse((await cache.get("conversation:conv-1"))!) as { userId: string };
    expect(conversation.userId).toBe("usr-new");
    expect(await cache.get("world-owner:w-1")).toBe("usr-new");
    expect(await cache.get(`conversations:user:${guest.id}`)).toBeNull();
    expect(JSON.parse((await cache.get("conversations:user:usr-new"))!)).toEqual(["conv-1"]);
  });

  it("rotates a password using a one-time code", async () => {
    const auth = new AuthService(new InMemoryCache(), mailer, config);
    await auth.register("reset@example.com", "password-segura-123");
    const { devCode } = await auth.requestPasswordReset("reset@example.com");
    await auth.resetPassword("reset@example.com", devCode!, "nueva-password-456");
    const result = await auth.login("reset@example.com", "nueva-password-456");
    expect(result.user.email).toBe("reset@example.com");
    await expect(auth.resetPassword("reset@example.com", devCode!, "otra-password-789")).rejects.toThrow();
  });
});
