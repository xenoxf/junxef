import { CanActivate, ExecutionContext, HttpException, HttpStatus, Inject, Injectable } from "@nestjs/common";
import { CACHE_PORT, type CachePort } from "../../domain/ports";

const AUTH_PATHS = new Set([
  "/auth/login",
  "/auth/register",
  "/auth/password-reset/request",
  "/auth/password-reset/confirm",
  "/api/v1/auth/login",
  "/api/v1/auth/register",
  "/api/v1/auth/password-reset/request",
  "/api/v1/auth/password-reset/confirm",
]);

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(@Inject(CACHE_PORT) private readonly cache: CachePort) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<{
      path?: string;
      originalUrl?: string;
      ip?: string;
      cookies?: Record<string, string>;
    }>();

    const path = (request.path ?? request.originalUrl ?? "").split("?")[0] ?? "";
    const isAuth = AUTH_PATHS.has(path);
    const windowMs = isAuth ? 15 * 60_000 : 60_000;
    const max = isAuth ? 10 : 120;

    // Cookies can be forged by the caller; the trusted proxy IP is the only
    // identity an unauthenticated guard can safely use.
    const identity = request.ip ?? "anonymous";
    const window = Math.floor(Date.now() / windowMs);
    const key = `ratelimit:${isAuth ? "auth" : "api"}:${identity}:${window}`;
    const current = Number((await this.cache.get(key)) ?? 0) + 1;
    await this.cache.set(key, String(current), Math.ceil(windowMs / 1000) * 2);

    if (current > max) {
      throw new HttpException("RATE_LIMITED", HttpStatus.TOO_MANY_REQUESTS);
    }
    return true;
  }
}
