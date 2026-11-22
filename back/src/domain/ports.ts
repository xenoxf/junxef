import type { RealtimeEvent } from "@junxef/shared";

export const DATABASE_PORT = Symbol("DatabasePort");
export const CACHE_PORT = Symbol("CachePort");
export const STREAM_PORT = Symbol("EventStreamPort");

export interface DatabasePort {
  readonly kind: "postgres" | "memory";
  ping(): Promise<boolean>;
  query<T>(text: string, params?: readonly unknown[]): Promise<T[]>;
  close(): Promise<void>;
}

export interface StreamEntry {
  id: string;
  event: RealtimeEvent;
}

export interface EventStreamPort {
  readonly kind: "redis" | "memory";
  append(key: string, event: RealtimeEvent): Promise<string>;
  read(key: string, afterId?: string): Promise<StreamEntry[]>;
  close(): Promise<void>;
}

export interface CachePort {
  readonly kind: "redis" | "memory";
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds?: number): Promise<void>;
  del(key: string): Promise<void>;
  ping(): Promise<boolean>;
  close(): Promise<void>;
}
