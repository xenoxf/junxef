import Redis from "ioredis";
import type { CachePort } from "../../domain/ports";

/** GET + SET in one Redis round trip: no other pod can interleave a write. */
const COMPARE_AND_SET = `
local current = redis.call('GET', KEYS[1])
local matches = (current == false and ARGV[4] == '1') or (current ~= false and current == ARGV[1])
if not matches then return 0 end
if tonumber(ARGV[3]) > 0 then
  redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3])
else
  redis.call('SET', KEYS[1], ARGV[2])
end
return 1
`;

export class RedisCache implements CachePort {
  readonly kind = "redis" as const;
  private readonly client: Redis;

  constructor(url: string) {
    this.client = new Redis(url, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
    });
    void this.client.connect().catch(() => undefined);
  }

  async get(key: string): Promise<string | null> {
    return this.client.get(key);
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    if (ttlSeconds && ttlSeconds > 0) {
      await this.client.set(key, value, "EX", ttlSeconds);
    } else {
      await this.client.set(key, value);
    }
  }

  async compareAndSet(
    key: string,
    expected: string | null,
    value: string,
    ttlSeconds = 0,
  ): Promise<boolean> {
    const result = await this.client.eval(
      COMPARE_AND_SET,
      1,
      key,
      expected ?? "",
      value,
      String(ttlSeconds > 0 ? Math.ceil(ttlSeconds) : 0),
      expected === null ? "1" : "0",
    );
    return Number(result) === 1;
  }

  async del(key: string): Promise<void> {
    await this.client.del(key);
  }

  async ping(): Promise<boolean> {
    try {
      return (await this.client.ping()) === "PONG";
    } catch {
      return false;
    }
  }

  async close(): Promise<void> {
    this.client.disconnect();
  }
}

export class InMemoryCache implements CachePort {
  readonly kind = "memory" as const;
  private readonly store = new Map<string, { value: string; expiresAt: number }>();

  async get(key: string): Promise<string | null> {
    return this.liveValue(key);
  }

  async set(key: string, value: string, ttlSeconds = 0): Promise<void> {
    this.store.set(key, {
      value,
      expiresAt: ttlSeconds > 0 ? Date.now() + ttlSeconds * 1000 : Number.MAX_SAFE_INTEGER,
    });
  }

  async compareAndSet(
    key: string,
    expected: string | null,
    value: string,
    ttlSeconds = 0,
  ): Promise<boolean> {
    // No await between read and write: JS's single-threaded scheduler makes the
    // check-and-set atomic with respect to every other task in this process.
    if (this.liveValue(key) !== expected) return false;
    await this.set(key, value, ttlSeconds);
    return true;
  }

  async del(key: string): Promise<void> {
    this.store.delete(key);
  }

  async ping(): Promise<boolean> {
    return false;
  }

  async close(): Promise<void> {
    this.store.clear();
  }

  private liveValue(key: string): string | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      this.store.delete(key);
      return null;
    }
    return entry.value;
  }
}
