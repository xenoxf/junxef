import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ForbiddenException, HttpException, UnauthorizedException } from "@nestjs/common";
import type { ExecutionContext } from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";
import { Reflector } from "@nestjs/core";
import { CSRF_COOKIE, GUEST_COOKIE, SESSION_COOKIE } from "@junxef/shared";
import { CsrfGuard } from "../src/modules/auth/csrf.guard";
import { AuthGuard, type AuthenticatedRequest } from "../src/modules/auth/auth.guard";
import { AuthService } from "../src/modules/auth/auth.service";
import { IS_PUBLIC_KEY } from "../src/modules/auth/public.decorator";
import { RateLimitGuard } from "../src/modules/security/rate-limit.guard";
import type { CachePort } from "../src/domain/ports";

/** Minimal ExecutionContext: only the HTTP request and the reflected metadata are read. */
const handler = () => undefined;
const controller = class TestController {};
const httpContext = (request: unknown): ExecutionContext =>
  ({
    switchToHttp: () => ({ getRequest: () => request }),
    getHandler: () => handler,
    getClass: () => controller,
  }) as unknown as ExecutionContext;

const csrfRequest = (
  method: string,
  cookies: Record<string, string> = {},
  headers: Record<string, string> = {},
) => ({
  method,
  cookies,
  header: vi.fn((name: string) =>
    Object.fromEntries(Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value]))[
      name.toLowerCase()
    ],
  ),
});

function memoryCache(): CachePort & { store: Map<string, string> } {
  const store = new Map<string, string>();
  const expiry = new Map<string, number>();
  const expiresAt = (ttl?: number) =>
    ttl && ttl > 0 ? Date.now() + ttl * 1000 : Number.MAX_SAFE_INTEGER;
  const live = (key: string): string | null => {
    const until = expiry.get(key) ?? Number.MAX_SAFE_INTEGER;
    if (until <= Date.now()) {
      store.delete(key);
      expiry.delete(key);
      return null;
    }
    return store.get(key) ?? null;
  };
  const write = (key: string, value: string, ttl?: number) => {
    store.set(key, value);
    expiry.set(key, expiresAt(ttl));
  };
  return {
    kind: "memory",
    store,
    get: vi.fn(async (key: string) => live(key)),
    set: vi.fn(async (key: string, value: string, ttl?: number) => {
      write(key, value, ttl);
    }),
    // Sin await entre lectura y escritura: es atómico en el event loop (igual
    // que InMemoryCache.compareAndSet).
    compareAndSet: vi.fn(
      async (key: string, expected: string | null, value: string, ttl?: number) => {
        if (live(key) !== expected) return false;
        write(key, value, ttl);
        return true;
      },
    ),
    del: vi.fn(async (key: string) => {
      store.delete(key);
      expiry.delete(key);
    }),
    ping: vi.fn(async () => true),
    close: vi.fn(async () => {
      store.clear();
      expiry.clear();
    }),
  };
}

describe("CsrfGuard", () => {
  const guard = new CsrfGuard();

  it.each(["GET", "HEAD", "OPTIONS"])("allows safe method %s without a CSRF token", (method) => {
    const request = csrfRequest(method, { [SESSION_COOKIE]: "session-1" });
    expect(guard.canActivate(httpContext(request))).toBe(true);
    expect(request.header).not.toHaveBeenCalled();
  });

  it("allows a mutation when cookie and header carry the same token", () => {
    const request = csrfRequest(
      "POST",
      { [SESSION_COOKIE]: "session-1", [CSRF_COOKIE]: "csrf-1" },
      { "x-csrf-token": "csrf-1" },
    );
    expect(guard.canActivate(httpContext(request))).toBe(true);
  });

  it("allows a mutation when a guest cookie is paired with a matching token", () => {
    const request = csrfRequest(
      "PATCH",
      { [GUEST_COOKIE]: "guest-1", [CSRF_COOKIE]: "csrf-1" },
      { "X-CSRF-Token": "csrf-1" },
    );
    expect(guard.canActivate(httpContext(request))).toBe(true);
  });

  it("allows a mutation without credentials because no ambient credential can be abused", () => {
    const request = csrfRequest("POST", {}, {});
    expect(guard.canActivate(httpContext(request))).toBe(true);
  });

  it("rejects a mutation with a session cookie but no header", () => {
    const request = csrfRequest("DELETE", { [SESSION_COOKIE]: "session-1", [CSRF_COOKIE]: "csrf-1" });
    expect(() => guard.canActivate(httpContext(request))).toThrow(ForbiddenException);
    expect(() => guard.canActivate(httpContext(request))).toThrow("CSRF_TOKEN_INVALID");
  });

  it("rejects a mutation with a header but no CSRF cookie", () => {
    const request = csrfRequest("POST", { [SESSION_COOKIE]: "session-1" }, { "x-csrf-token": "csrf-1" });
    expect(() => guard.canActivate(httpContext(request))).toThrow("CSRF_TOKEN_INVALID");
  });

  it("rejects a cookie/header mismatch", () => {
    const request = csrfRequest(
      "PUT",
      { [GUEST_COOKIE]: "guest-1", [CSRF_COOKIE]: "csrf-1" },
      { "x-csrf-token": "csrf-other" },
    );
    expect(() => guard.canActivate(httpContext(request))).toThrow("CSRF_TOKEN_INVALID");
  });
});

describe("AuthGuard", () => {
  const reflect = { getAllAndOverride: vi.fn() };
  const auth = {
    validateSession: vi.fn(),
    findUserById: vi.fn(),
    validateGuest: vi.fn(),
  };
  // Neither AuthService nor ConfigService is exercised here: the guard only consumes
  // three methods of the service, so they are mocked directly.
  const config = { get: vi.fn() } as unknown as ConfigService;
  void config;
  const guard = new AuthGuard(reflect as unknown as Reflector, auth as unknown as AuthService);
  const request = (cookies: Record<string, string> = {}) => ({ cookies }) as AuthenticatedRequest;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("short-circuits public routes and still checks the handler/class metadata", async () => {
    reflect.getAllAndOverride.mockReturnValue(true);
    expect(await guard.canActivate(httpContext(request()))).toBe(true);
    expect(reflect.getAllAndOverride).toHaveBeenCalledWith(IS_PUBLIC_KEY, [handler, controller]);
    expect(auth.validateSession).not.toHaveBeenCalled();
    expect(auth.validateGuest).not.toHaveBeenCalled();
  });

  it("populates user, owner and session from a valid session cookie", async () => {
    reflect.getAllAndOverride.mockReturnValue(false);
    auth.validateSession.mockResolvedValue({ id: "sess-1", userId: "usr-1" });
    auth.findUserById.mockResolvedValue({ id: "usr-1", email: "ana@example.com", name: "Ana" });
    const req = request({ [SESSION_COOKIE]: "sess-1" });

    expect(await guard.canActivate(httpContext(req))).toBe(true);
    expect(auth.validateSession).toHaveBeenCalledWith("sess-1");
    expect(auth.findUserById).toHaveBeenCalledWith("usr-1");
    expect(req.authUser).toEqual({ id: "usr-1", email: "ana@example.com", name: "Ana" });
    expect(req.authOwnerId).toBe("usr-1");
    expect(req.authSessionId).toBe("sess-1");
    expect(auth.validateGuest).not.toHaveBeenCalled();
  });

  it("falls back to a valid guest when the session is not valid", async () => {
    reflect.getAllAndOverride.mockReturnValue(false);
    auth.validateSession.mockResolvedValue(null);
    auth.validateGuest.mockResolvedValue({ id: "guest-1" });
    const req = request({ [SESSION_COOKIE]: "missing", [GUEST_COOKIE]: "guest-1" });

    expect(await guard.canActivate(httpContext(req))).toBe(true);
    expect(auth.validateGuest).toHaveBeenCalledWith("guest-1");
    expect(req.authOwnerId).toBe("guest-1");
    expect(req.authUser).toBeUndefined();
    expect(req.authSessionId).toBe("guest-1");
  });

  it("usa el guestId como sessionId estable y único para cada invitado", async () => {
    reflect.getAllAndOverride.mockReturnValue(false);
    auth.validateSession.mockResolvedValue(null);
    auth.validateGuest.mockImplementation(async (id: string) => ({ id }));
    const first = request({ [GUEST_COOKIE]: "guest-a" });
    const second = request({ [GUEST_COOKIE]: "guest-b" });

    expect(await guard.canActivate(httpContext(first))).toBe(true);
    expect(await guard.canActivate(httpContext(second))).toBe(true);
    expect(first.authSessionId).toBe("guest-a");
    expect(second.authSessionId).toBe("guest-b");
    expect(first.authOwnerId).toBe("guest-a");
    expect(second.authOwnerId).toBe("guest-b");
    expect(first.authSessionId).not.toBe(second.authSessionId);
  });

  it("falls back to a guest when the session user no longer exists", async () => {
    reflect.getAllAndOverride.mockReturnValue(false);
    auth.validateSession.mockResolvedValue({ id: "sess-1", userId: "usr-deleted" });
    auth.findUserById.mockResolvedValue(null);
    auth.validateGuest.mockResolvedValue({ id: "guest-1" });
    const req = request({ [SESSION_COOKIE]: "sess-1", [GUEST_COOKIE]: "guest-1" });

    expect(await guard.canActivate(httpContext(req))).toBe(true);
    expect(req.authOwnerId).toBe("guest-1");
    expect(req.authSessionId).toBe("guest-1");
    expect(req.authUser).toBeUndefined();
  });

  it("rejects an invalid guest session", async () => {
    reflect.getAllAndOverride.mockReturnValue(false);
    auth.validateGuest.mockResolvedValue(null);
    await expect(guard.canActivate(httpContext(request({ [GUEST_COOKIE]: "expired" })))).rejects.toThrow(
      UnauthorizedException,
    );
    expect(auth.validateGuest).toHaveBeenCalledWith("expired");
  });

  it("rejects a request without cookies without even consulting the guest store", async () => {
    reflect.getAllAndOverride.mockReturnValue(false);
    await expect(guard.canActivate(httpContext(request()))).rejects.toThrow("Necesitas una sesión");
    expect(auth.validateSession).not.toHaveBeenCalled();
    expect(auth.validateGuest).not.toHaveBeenCalled();
  });
});

describe("RateLimitGuard", () => {
  const fixedNow = new Date("2026-01-01T00:00:00.000Z");
  let cache: ReturnType<typeof memoryCache>;
  let guard: RateLimitGuard;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(fixedNow);
    // El backend se publica directamente: no se confía en XFF por defecto.
    vi.stubEnv("TRUST_PROXY", "0");
    cache = memoryCache();
    guard = new RateLimitGuard(cache);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  const ctx = (request: Record<string, unknown>) => httpContext(request);

  it("allows requests below the API limit with a fixed 60s window key", async () => {
    for (let i = 0; i < 5; i += 1) {
      expect(await guard.canActivate(ctx({ path: "/worlds", ip: "1.2.3.4" }))).toBe(true);
    }
    const window = Math.floor(fixedNow.getTime() / 60_000);
    expect(cache.get).toHaveBeenCalledWith(`ratelimit:api:1.2.3.4:${window}`);
    expect(cache.set).toHaveBeenLastCalledWith(`ratelimit:api:1.2.3.4:${window}`, "5", 120);
  });

  it("rejects the 121st API request in the same window", async () => {
    const request = { path: "/worlds", ip: "1.2.3.4" };
    for (let i = 0; i < 120; i += 1) expect(await guard.canActivate(ctx(request))).toBe(true);
    await expect(guard.canActivate(ctx(request))).rejects.toMatchObject({
      status: 429,
      response: "RATE_LIMITED",
    });
    expect(cache.get).toHaveBeenCalledTimes(121);
  });

  it("applies the stricter 10-request auth limit with a 15 minute window", async () => {
    const request = { path: "/auth/login", ip: "5.6.7.8" };
    for (let i = 0; i < 10; i += 1) expect(await guard.canActivate(ctx(request))).toBe(true);
    await expect(guard.canActivate(ctx(request))).rejects.toBeInstanceOf(HttpException);
    const window = Math.floor(fixedNow.getTime() / (15 * 60_000));
    expect(cache.set).toHaveBeenLastCalledWith(`ratelimit:auth:5.6.7.8:${window}`, "11", 1800);
  });

  it("falls back to originalUrl and identifies missing IPs as anonymous", async () => {
    await guard.canActivate(ctx({ originalUrl: "/auth/register?invite=1" }));
    const window = Math.floor(fixedNow.getTime() / (15 * 60_000));
    expect(cache.set).toHaveBeenCalledWith(`ratelimit:auth:anonymous:${window}`, "1", 1800);
  });

  it("resets the count in the next time window", async () => {
    const request = { path: "/auth/login", ip: "5.6.7.8" };
    for (let i = 0; i < 10; i += 1) expect(await guard.canActivate(ctx(request))).toBe(true);
    await vi.advanceTimersByTimeAsync(15 * 60_000 + 1);
    expect(await guard.canActivate(ctx(request))).toBe(true);
    const window = Math.floor(Date.now() / (15 * 60_000));
    expect(cache.set).toHaveBeenLastCalledWith(`ratelimit:auth:5.6.7.8:${window}`, "1", 1800);
  });

  it("keeps separate counters for different IPs", async () => {
    for (let i = 0; i < 120; i += 1) {
      expect(await guard.canActivate(ctx({ path: "/worlds", ip: "1.2.3.4" }))).toBe(true);
    }
    expect(await guard.canActivate(ctx({ path: "/worlds", ip: "9.9.9.9" }))).toBe(true);
    expect(cache.store.size).toBe(2);
  });

  it("ignora X-Forwarded-For falsificado cuando TRUST_PROXY está desactivado", async () => {
    const request = (spoofed: string) => ({
      path: "/worlds",
      socket: { remoteAddress: "203.0.113.10" },
      headers: { "x-forwarded-for": spoofed },
    });
    for (let i = 0; i < 120; i += 1) {
      expect(await guard.canActivate(ctx(request(`falso-${i}`)))).toBe(true);
    }
    await expect(guard.canActivate(ctx(request("9.9.9.9")))).rejects.toMatchObject({
      status: 429,
      response: "RATE_LIMITED",
    });
    const window = Math.floor(fixedNow.getTime() / 60_000);
    expect(cache.set).toHaveBeenCalledWith(`ratelimit:api:203.0.113.10:${window}`, "120", 120);
    expect(cache.store.size).toBe(1);
  });

  it("con TRUST_PROXY=1 solo cuenta el último hop de X-Forwarded-For", async () => {
    vi.stubEnv("TRUST_PROXY", "1");
    const request = (xff: string) => ({
      path: "/auth/login",
      socket: { remoteAddress: "10.0.0.1" },
      headers: { "x-forwarded-for": xff },
    });
    for (let i = 0; i < 10; i += 1) {
      expect(await guard.canActivate(ctx(request(`falso-${i}, 198.51.100.7`)))).toBe(true);
    }
    await expect(guard.canActivate(ctx(request("otro, 198.51.100.7")))).rejects.toMatchObject({
      status: 429,
    });
    const window = Math.floor(fixedNow.getTime() / (15 * 60_000));
    expect(cache.set).toHaveBeenCalledWith(`ratelimit:auth:198.51.100.7:${window}`, "10", 1800);
    expect(cache.store.size).toBe(1);
    // Un último hop distinto sí tiene su propio bucket.
    expect(await guard.canActivate(ctx(request("198.51.100.8")))).toBe(true);
  });

  it("añade un bucket por usuario que una botnet no puede evadir rotando IPs", async () => {
    const request = (ip: string, owner: string) => ({ path: "/worlds", ip, authOwnerId: owner });
    for (let i = 0; i < 120; i += 1) {
      expect(await guard.canActivate(ctx(request(`203.0.113.${i + 1}`, "usr-1")))).toBe(true);
    }
    await expect(guard.canActivate(ctx(request("198.51.100.99", "usr-1")))).rejects.toMatchObject({
      status: 429,
      response: "RATE_LIMITED",
    });
    const window = Math.floor(fixedNow.getTime() / 60_000);
    expect(cache.get).toHaveBeenCalledWith(`ratelimit:api:user:usr-1:${window}`);
    expect(cache.set).toHaveBeenCalledWith(`ratelimit:api:user:usr-1:${window}`, "121", 120);
    // Otro usuario con la misma IP conserva su propio bucket.
    expect(await guard.canActivate(ctx(request("198.51.100.99", "usr-2")))).toBe(true);
  });

  it("resuelve el dueño desde cookies validadas aunque AuthGuard aún no haya corrido", async () => {
    const auth = {
      validateSession: vi.fn(async () => ({ id: "sess-9", userId: "usr-9" })),
      validateGuest: vi.fn(async () => null),
    } as unknown as AuthService;
    const guarded = new RateLimitGuard(cache, auth);
    const request = (ip: string) => ({ path: "/worlds", ip, cookies: { [SESSION_COOKIE]: "sess-9" } });

    for (let i = 0; i < 120; i += 1) {
      expect(await guarded.canActivate(ctx(request(`203.0.113.${i + 1}`)))).toBe(true);
    }
    await expect(guarded.canActivate(ctx(request("198.51.100.99")))).rejects.toMatchObject({
      status: 429,
    });
    const window = Math.floor(fixedNow.getTime() / 60_000);
    expect(auth.validateSession).toHaveBeenCalledWith("sess-9");
    expect(cache.set).toHaveBeenCalledWith(`ratelimit:api:user:usr-9:${window}`, "121", 120);
  });
});
