import { Inject, Injectable, OnModuleInit } from "@nestjs/common";
import {
  DATABASE_PORT,
  type DatabasePort,
  type WorldEventRecord,
  type WorldRecord,
  type WorldStorePort,
} from "../../domain/ports";

interface WorldRow {
  id: string;
  owner_id: string | null;
  session_id: string | null;
  title: string | null;
  revision: number | string;
  state: string;
  created_at: string | Date;
  updated_at: string | Date;
}

interface WorldEventRow {
  world_id: string;
  revision: number | string;
  delta: string;
  source: string;
  created_at: string | Date;
}

/**
 * Durable counterpart to the Redis-backed world cache. The UNIQUE constraint
 * on (world_id, revision) makes event appends safe across pods; Redis stays a
 * hot cache and can expire without losing the lesson history.
 */
@Injectable()
export class PostgresWorldStore implements WorldStorePort, OnModuleInit {
  private ready = false;
  private readonly enabled: boolean;

  constructor(@Inject(DATABASE_PORT) private readonly db: DatabasePort) {
    this.enabled = db.kind === "postgres";
  }

  get available(): boolean {
    return this.enabled && this.ready;
  }

  async onModuleInit(): Promise<void> {
    if (!this.enabled) return;
    const schema = `
      CREATE TABLE IF NOT EXISTS worlds (
        id TEXT PRIMARY KEY,
        owner_id TEXT,
        session_id TEXT,
        title TEXT,
        revision INTEGER NOT NULL DEFAULT 0,
        state TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL
      );
      CREATE INDEX IF NOT EXISTS worlds_owner_idx ON worlds (owner_id);
      CREATE TABLE IF NOT EXISTS world_events (
        id BIGSERIAL PRIMARY KEY,
        world_id TEXT NOT NULL,
        revision INTEGER NOT NULL,
        delta TEXT NOT NULL,
        source TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL,
        UNIQUE (world_id, revision)
      );
      CREATE INDEX IF NOT EXISTS world_events_world_revision_idx
        ON world_events (world_id, revision);
    `;
    for (let attempt = 0; attempt < 10; attempt++) {
      try {
        await this.db.query(schema);
        this.ready = true;
        return;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
      }
    }
    this.ready = false;
  }

  async upsertWorld(world: WorldRecord): Promise<void> {
    if (!this.available) return;
    await this.db.query(
      `INSERT INTO worlds
         (id, owner_id, session_id, title, revision, state, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (id) DO UPDATE SET
         title = EXCLUDED.title,
         revision = EXCLUDED.revision,
         state = EXCLUDED.state,
         owner_id = COALESCE(EXCLUDED.owner_id, worlds.owner_id),
         session_id = COALESCE(EXCLUDED.session_id, worlds.session_id),
         updated_at = EXCLUDED.updated_at`,
      [
        world.id,
        world.ownerId,
        world.sessionId,
        world.title,
        world.revision,
        world.state,
        world.createdAt,
        world.updatedAt,
      ],
    );
  }

  async getWorld(worldId: string): Promise<WorldRecord | null> {
    if (!this.available) return null;
    const rows = await this.db.query<WorldRow>(
      "SELECT * FROM worlds WHERE id = $1 LIMIT 1",
      [worldId],
    );
    const row = rows[0];
    if (!row) return null;
    return {
      id: row.id,
      ownerId: row.owner_id,
      sessionId: row.session_id,
      title: row.title,
      revision: Number(row.revision),
      state: row.state,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  async getOwner(worldId: string): Promise<string | null> {
    if (!this.available) return null;
    const rows = await this.db.query<{ owner_id: string | null }>(
      "SELECT owner_id FROM worlds WHERE id = $1 LIMIT 1",
      [worldId],
    );
    return rows[0]?.owner_id ?? null;
  }

  async appendEvent(event: WorldEventRecord): Promise<boolean> {
    if (!this.available) return false;
    const rows = await this.db.query<{ revision: number | string }>(
      `INSERT INTO world_events (world_id, revision, delta, source, created_at)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (world_id, revision) DO NOTHING
       RETURNING revision`,
      [event.worldId, event.revision, event.delta, event.source, event.createdAt],
    );
    return rows.length > 0;
  }

  async getEvents(worldId: string, afterRevision = 0): Promise<WorldEventRecord[]> {
    if (!this.available) return [];
    const rows = await this.db.query<WorldEventRow>(
      `SELECT world_id, revision, delta, source, created_at
       FROM world_events
       WHERE world_id = $1 AND revision > $2
       ORDER BY revision ASC`,
      [worldId, afterRevision],
    );
    return rows.map((row) => ({
      worldId: row.world_id,
      revision: Number(row.revision),
      delta: row.delta,
      source: row.source,
      createdAt: String(row.created_at),
    }));
  }

  async deleteEventsAfter(worldId: string, revision: number): Promise<void> {
    if (!this.available) return;
    await this.db.query(
      "DELETE FROM world_events WHERE world_id = $1 AND revision > $2",
      [worldId, revision],
    );
  }
}
