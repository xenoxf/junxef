import { describe, expect, it } from "vitest";
import { HealthController } from "../src/modules/health/health.controller";
import { SessionService } from "../src/modules/session/session.service";
import { InMemoryCache } from "../src/infrastructure/redis/cache.adapter";
import { InMemoryDatabase } from "../src/infrastructure/postgres/database.adapter";

describe("anonymous sessions", () => {
  it("creates an opaque, expiring session with no PII", async () => {
    const cache = new InMemoryCache();
    const service = new SessionService(cache);
    const session = await service.create(60);

    expect(session.id.length).toBeGreaterThanOrEqual(16);
    expect(session.id).not.toContain("-");
    expect(session.ttlSeconds).toBe(60);
    expect(Object.keys(session).sort()).toEqual(
      ["createdAt", "expiresAt", "id", "ttlSeconds"],
    );
    expect((await service.find(session.id))?.id).toBe(session.id);

    await service.revoke(session.id);
    expect(await service.find(session.id)).toBeNull();
  });
});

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
