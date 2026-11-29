import type { RealtimeEvent } from "@junxef/shared";

export const DATABASE_PORT = Symbol("DatabasePort");
export const CACHE_PORT = Symbol("CachePort");
export const STREAM_PORT = Symbol("EventStreamPort");
export const WORLD_STORE_PORT = Symbol("WorldStorePort");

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
  /** Atomic compare-and-set. `expected === null` means "only if absent". */
  compareAndSet(
    key: string,
    expected: string | null,
    value: string,
    ttlSeconds?: number,
  ): Promise<boolean>;
  del(key: string): Promise<void>;
  ping(): Promise<boolean>;
  close(): Promise<void>;
}

/** Serialized rows: the SQL adapter owns the schema, the runtime owns the JSON shapes. */
export interface WorldRecord {
  id: string;
  ownerId: string | null;
  sessionId: string | null;
  title: string | null;
  revision: number;
  state: string;
  createdAt: string;
  updatedAt: string;
}

export interface WorldEventRecord {
  worldId: string;
  revision: number;
  delta: string;
  source: string;
  createdAt: string;
}

/**
 * Durable event log. Only enabled when a real Postgres database is configured;
 * with the in-memory adapter the world runtime keeps using Redis as before.
 */
export interface WorldStorePort {
  readonly available: boolean;
  upsertWorld(world: WorldRecord): Promise<void>;
  getWorld(worldId: string): Promise<WorldRecord | null>;
  getOwner(worldId: string): Promise<string | null>;
  /** False when UNIQUE(world_id, revision) rejected the insert. */
  appendEvent(event: WorldEventRecord): Promise<boolean>;
  getEvents(worldId: string, afterRevision?: number): Promise<WorldEventRecord[]>;
  deleteEventsAfter(worldId: string, revision: number): Promise<void>;
}
