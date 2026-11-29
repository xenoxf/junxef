import { Injectable } from "@nestjs/common";
import type { WorldSnapshot } from "@junxef/shared";

interface PendingSnapshot {
  worldId: string;
  revision: number;
  resolve: (snapshot: WorldSnapshot | null) => void;
  timer: NodeJS.Timeout;
}

/**
 * Bridges the fire-and-forget agent loop with the browser renderer.
 *
 * `world.screenshot` emits a request on the SSE stream; the client captures the
 * stage and POSTs it back. The runner awaits that upload so the model can see
 * its own work in the next turn. If the browser is not connected, the wait
 * expires and the agent falls back to the structured world description.
 */
@Injectable()
export class SnapshotCoordinator {
  private readonly pending = new Map<string, PendingSnapshot[]>();
  private readonly recent = new Map<string, { snapshot: WorldSnapshot; expiresAt: number }>();

  waitFor(
    runId: string,
    worldId: string,
    revision: number,
    timeoutMs: number,
  ): Promise<WorldSnapshot | null> {
    const recent = this.recent.get(runId);
    if (
      recent &&
      recent.expiresAt > Date.now() &&
      recent.snapshot.worldId === worldId &&
      recent.snapshot.revision >= revision
    ) {
      this.recent.delete(runId);
      return Promise.resolve(recent.snapshot);
    }

    return new Promise((resolve) => {
      const entry: PendingSnapshot = {
        worldId,
        revision,
        resolve,
        timer: setTimeout(() => {
          this.remove(runId, entry);
          resolve(null);
        }, timeoutMs),
      };
      const list = this.pending.get(runId) ?? [];
      list.push(entry);
      this.pending.set(runId, list);
    });
  }

  resolve(runId: string, snapshot: WorldSnapshot): boolean {
    const list = this.pending.get(runId);
    if (!list || list.length === 0) {
      this.recent.set(runId, { snapshot, expiresAt: Date.now() + 30_000 });
      return false;
    }
    const index = list.findIndex(
      (entry) => entry.worldId === snapshot.worldId && snapshot.revision >= entry.revision,
    );
    if (index < 0) {
      // Un snapshot de otro mundo/revisión no debe resolver un waiter ajeno.
      this.recent.set(runId, { snapshot, expiresAt: Date.now() + 30_000 });
      return false;
    }
    const entry = list.splice(index, 1)[0]!;
    clearTimeout(entry.timer);
    if (list.length === 0) this.pending.delete(runId);
    entry.resolve(snapshot);
    return true;
  }

  private remove(runId: string, entry: PendingSnapshot): void {
    const list = this.pending.get(runId);
    if (!list) return;
    const next = list.filter((item) => item !== entry);
    if (next.length === 0) this.pending.delete(runId);
    else this.pending.set(runId, next);
  }
}
