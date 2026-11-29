import { Inject, Injectable, OnModuleInit } from "@nestjs/common";
import { DATABASE_PORT, type DatabasePort } from "../../domain/ports.js";

export interface ConversationRecord {
  id: string;
  sessionId: string;
  userId: string;
  worldId: string;
  title: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
  lastGoal?: string;
}

export interface MessageRecord {
  role: "user" | "assistant";
  content: string;
}

interface ConversationRow {
  id: string;
  session_id: string;
  user_id: string;
  world_id: string;
  title: string;
  archived: boolean;
  created_at: string | Date;
  updated_at: string | Date;
  last_goal: string | null;
}

interface MessageRow {
  role: "user" | "assistant";
  content: string;
  created_at: string | Date;
}

const toRecord = (row: ConversationRow): ConversationRecord => ({
  id: row.id,
  sessionId: row.session_id,
  userId: row.user_id,
  worldId: row.world_id,
  title: row.title,
  archived: Boolean(row.archived),
  createdAt: String(row.created_at),
  updatedAt: String(row.updated_at),
  ...(row.last_goal ? { lastGoal: row.last_goal } : {}),
});

/**
 * Persistencia SQL de conversaciones y mensajes. Se activa solo cuando el
 * puerto de base de datos es Postgres real; con el adaptador en memoria el
 * servicio de agente sigue usando Redis como antes (tests y desarrollo).
 */
@Injectable()
export class ConversationStore implements OnModuleInit {
  readonly enabled: boolean;
  private ready = false;

  constructor(@Inject(DATABASE_PORT) private readonly db: DatabasePort) {
    this.enabled = db.kind === "postgres";
  }

  async onModuleInit(): Promise<void> {
    if (!this.enabled) return;
    const schema = `
        CREATE TABLE IF NOT EXISTS conversations (
          id TEXT PRIMARY KEY,
          session_id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          world_id TEXT NOT NULL,
          title TEXT NOT NULL DEFAULT '',
          last_goal TEXT,
          archived BOOLEAN NOT NULL DEFAULT false,
          created_at TIMESTAMPTZ NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL
        );
        CREATE INDEX IF NOT EXISTS conversations_user_idx ON conversations (user_id, updated_at DESC);
        CREATE TABLE IF NOT EXISTS messages (
          id BIGSERIAL PRIMARY KEY,
          conversation_id TEXT NOT NULL,
          role TEXT NOT NULL,
          content TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL
        );
        CREATE INDEX IF NOT EXISTS messages_conversation_idx ON messages (conversation_id, created_at);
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

  async upsert(conversation: ConversationRecord): Promise<void> {
    if (!this.ready) return;
    await this.db.query(
      `INSERT INTO conversations
        (id, session_id, user_id, world_id, title, last_goal, archived, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT (id) DO UPDATE SET
         world_id = EXCLUDED.world_id,
         title = EXCLUDED.title,
         last_goal = EXCLUDED.last_goal,
         archived = EXCLUDED.archived,
         updated_at = EXCLUDED.updated_at`,
      [
        conversation.id,
        conversation.sessionId,
        conversation.userId,
        conversation.worldId,
        conversation.title,
        conversation.lastGoal ?? null,
        conversation.archived,
        conversation.createdAt,
        conversation.updatedAt,
      ],
    );
  }

  async get(id: string): Promise<ConversationRecord | null> {
    if (!this.ready) return null;
    const rows = await this.db.query<ConversationRow>(
      "SELECT * FROM conversations WHERE id = $1 LIMIT 1",
      [id],
    );
    const row = rows[0];
    return row ? toRecord(row) : null;
  }

  async list(
    userId: string,
    options: { query?: string; includeArchived?: boolean } = {},
  ): Promise<ConversationRecord[]> {
    if (!this.ready) return [];
    const clauses = ["user_id = $1"];
    const params: unknown[] = [userId];
    if (!options.includeArchived) clauses.push("archived = false");
    if (options.query) {
      params.push(`%${options.query.toLowerCase()}%`);
      clauses.push(`(lower(title) LIKE $${params.length} OR lower(COALESCE(last_goal, '')) LIKE $${params.length})`);
    }
    const rows = await this.db.query<ConversationRow>(
      `SELECT * FROM conversations WHERE ${clauses.join(" AND ")} ORDER BY updated_at DESC LIMIT 100`,
      params,
    );
    return rows.map(toRecord);
  }

  /**
   * Transfiere en SQL todas las conversaciones de un invitado a su cuenta.
   * `session_id` pasa a ser el id estable del usuario para que el índice
   * `session-world:*` migrado siga apuntando a la misma identidad.
   * Devuelve las filas migradas para que la capa de caché pueda replicar el
   * cambio; con el adaptador en memoria no hace nada.
   */
  async claimOwner(
    guestId: string,
    userId: string,
  ): Promise<Array<{ id: string; sessionId: string; worldId: string }>> {
    if (!this.ready || !guestId || !userId || guestId === userId) return [];
    const rows = await this.db.query<Pick<ConversationRow, "id" | "session_id" | "world_id">>(
      "SELECT id, session_id, world_id FROM conversations WHERE user_id = $1",
      [guestId],
    );
    await this.db.query(
      "UPDATE conversations SET user_id = $1, session_id = $2 WHERE user_id = $3",
      [userId, userId, guestId],
    );
    return rows.map((row) => ({ id: row.id, sessionId: row.session_id, worldId: row.world_id }));
  }

  async setTitle(id: string, userId: string, title: string): Promise<boolean> {
    if (!this.ready) return false;
    await this.db.query(
      "UPDATE conversations SET title = $1, updated_at = $2 WHERE id = $3 AND user_id = $4",
      [title.slice(0, 160), new Date().toISOString(), id, userId],
    );
    return true;
  }

  async setArchived(id: string, userId: string, archived: boolean): Promise<boolean> {
    if (!this.ready) return false;
    await this.db.query(
      "UPDATE conversations SET archived = $1, updated_at = $2 WHERE id = $3 AND user_id = $4",
      [archived, new Date().toISOString(), id, userId],
    );
    return true;
  }

  async remove(id: string, userId: string): Promise<boolean> {
    if (!this.ready) return false;
    await this.db.query("DELETE FROM messages WHERE conversation_id = $1", [id]);
    await this.db.query("DELETE FROM conversations WHERE id = $1 AND user_id = $2", [id, userId]);
    return true;
  }

  async replaceHistory(conversationId: string, messages: MessageRecord[]): Promise<void> {
    if (!this.ready) return;
    await this.db.query("DELETE FROM messages WHERE conversation_id = $1", [conversationId]);
    const now = Date.now();
    for (let index = 0; index < messages.length; index++) {
      const message = messages[index]!;
      await this.db.query(
        "INSERT INTO messages (conversation_id, role, content, created_at) VALUES ($1,$2,$3,$4)",
        [conversationId, message.role, message.content, new Date(now + index).toISOString()],
      );
    }
  }

  async loadHistory(conversationId: string, limit = 24): Promise<MessageRecord[]> {
    if (!this.ready) return [];
    const rows = await this.db.query<MessageRow>(
      "SELECT role, content FROM messages WHERE conversation_id = $1 ORDER BY created_at DESC LIMIT $2",
      [conversationId, limit],
    );
    return rows.reverse().map((row) => ({ role: row.role, content: row.content }));
  }
}
