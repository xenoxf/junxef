import { Pool } from "pg";
import type { DatabasePort } from "../../domain/ports";

export class PostgresDatabase implements DatabasePort {
  readonly kind = "postgres" as const;
  private readonly pool: Pool;

  constructor(connectionString: string) {
    this.pool = new Pool({ connectionString, max: 10, connectionTimeoutMillis: 2000 });
  }

  async ping(): Promise<boolean> {
    try {
      await this.pool.query("SELECT 1");
      return true;
    } catch {
      return false;
    }
  }

  async query<T>(text: string, params: readonly unknown[] = []): Promise<T[]> {
    const result = await this.pool.query(text, params as unknown[]);
    return result.rows as T[];
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

export class InMemoryDatabase implements DatabasePort {
  readonly kind = "memory" as const;

  async ping(): Promise<boolean> {
    return false;
  }

  async query<T>(): Promise<T[]> {
    return [];
  }

  async close(): Promise<void> {
    return;
  }
}
