import { CanActivate, ExecutionContext, HttpException, HttpStatus, Inject, Injectable } from "@nestjs/common";
import { CACHE_PORT, type CachePort } from "../../domain/ports";

const AUTH_PATHS = ["/auth/login", "/auth/register", "/auth/password-reset/request", "/auth/password-reset/confirm"];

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

    const path = request.path ?? request.originalUrl ?? "";
    const isAuth = AUTH_PATHS.some((item) => path.includes(item));
    const windowMs = isAuth ? 15 * 60_000 : 60_000;
    const max = isAuth ? 10 : 120;

    // Never trust a client-supplied header for rate limiting: it can be spoofed.
    const identity =
      request.cookies?.junxef_session ?? request.cookies?.junxef_guest ?? request.ip ?? "anonymous";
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
