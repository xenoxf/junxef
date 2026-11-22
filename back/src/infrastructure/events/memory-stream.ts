import type { EventStreamPort, StreamEntry } from "../../domain/ports";
import type { RealtimeEvent } from "@junxef/shared";

export class InMemoryEventStream implements EventStreamPort {
  readonly kind = "memory" as const;
  private readonly streams = new Map<string, StreamEntry[]>();
  private counter = 0;

  async append(key: string, event: RealtimeEvent): Promise<string> {
    const id = String(++this.counter);
    const entries = this.streams.get(key) ?? [];
    entries.push({ id, event });
    if (entries.length > 500) entries.splice(0, entries.length - 500);
    this.streams.set(key, entries);
    return id;
  }

  async read(key: string, afterId = "0"): Promise<StreamEntry[]> {
    const after = Number(afterId);
    return (this.streams.get(key) ?? []).filter((entry) => Number(entry.id) > after);
  }

  async close(): Promise<void> {
    this.streams.clear();
  }
}
