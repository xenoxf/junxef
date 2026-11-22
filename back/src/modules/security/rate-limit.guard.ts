import { CanActivate, ExecutionContext, HttpException, HttpStatus, Inject, Injectable } from "@nestjs/common";
import { CACHE_PORT, type CachePort } from "../../domain/ports";

const WINDOW_MS = 60_000;
const MAX_REQUESTS = 120;

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(@Inject(CACHE_PORT) private readonly cache: CachePort) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<{
      header: (name: string) => string | undefined;
      ip?: string;
    }>();
    const identity = request.header("x-session-id") ?? request.ip ?? "anonymous";
    const window = Math.floor(Date.now() / WINDOW_MS);
    const key = `ratelimit:${identity}:${window}`;
    const current = Number((await this.cache.get(key)) ?? 0) + 1;
    await this.cache.set(key, String(current), 120);
    if (current > MAX_REQUESTS) {
      throw new HttpException("RATE_LIMITED", HttpStatus.TOO_MANY_REQUESTS);
    }
    return true;
  }
}
