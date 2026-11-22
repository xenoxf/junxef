import { Inject, Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import {
  AnonymousSessionSchema,
  DEFAULT_SESSION_TTL_SECONDS,
  type AnonymousSession,
} from "@junxef/shared";
import { CACHE_PORT, type CachePort } from "../../domain/ports";

@Injectable()
export class SessionService {
  constructor(
    @Inject(CACHE_PORT) private readonly cache: CachePort,
  ) {}

  async create(ttlSeconds = DEFAULT_SESSION_TTL_SECONDS): Promise<AnonymousSession> {
    const now = Date.now();
    const session: AnonymousSession = {
      id: randomUUID().replaceAll("-", "") + randomUUID().slice(0, 8),
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + ttlSeconds * 1000).toISOString(),
      ttlSeconds,
    };
    const parsed = AnonymousSessionSchema.parse(session);
    await this.cache.set(`session:${parsed.id}`, JSON.stringify(parsed), ttlSeconds);
    return parsed;
  }

  async find(id: string): Promise<AnonymousSession | null> {
    const raw = await this.cache.get(`session:${id}`);
    if (!raw) return null;
    try {
      return AnonymousSessionSchema.parse(JSON.parse(raw));
    } catch {
      return null;
    }
  }

  async revoke(id: string): Promise<void> {
    await this.cache.del(`session:${id}`);
  }
}
