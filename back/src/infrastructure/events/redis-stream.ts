import Redis from "ioredis";
import type { RealtimeEvent } from "@junxef/shared";
import type { EventStreamPort, StreamEntry } from "../../domain/ports";

export class RedisEventStream implements EventStreamPort {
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

  async append(key: string, event: RealtimeEvent): Promise<string> {
    return (await this.client.xadd(
      `stream:${key}`,
      "MAXLEN",
      "~",
      "1000",
      "*",
      "event",
      JSON.stringify(event),
    )) as string;
  }

  async read(key: string, afterId = "0"): Promise<StreamEntry[]> {
    const start = afterId === "0" ? "-" : `(${afterId}`;
    const result = (await this.client.xrange(`stream:${key}`, start, "+")) as Array<
      [string, string[]]
    >;
    const entries: StreamEntry[] = [];
    for (const [id, fields] of result) {
      const index = fields.indexOf("event");
      const raw = index >= 0 ? fields[index + 1] : undefined;
      if (!raw) continue;
      try {
        entries.push({ id, event: JSON.parse(raw) as RealtimeEvent });
      } catch {
        // skip malformed entries
      }
    }
    return entries;
  }

  async close(): Promise<void> {
    this.client.disconnect();
  }
}
