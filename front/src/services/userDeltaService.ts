import type { World } from "@junxef/shared";
import { log } from "./logService";
import { useAppStore } from "../store/useAppStore";
import { ApiError } from "./client";
import { getWorld, worldService } from "./worldService";

const DEBOUNCE_MS = 120;

/**
 * Interaction callbacks (pointermove, wheel) fire much faster than a POST can
 * complete. Coalescing them and flushing serially keeps the optimistic
 * revision in sync with the server, so two rapid gestures can never send the
 * same revision twice (which the backend rejects with 409).
 */
export class UserDeltaQueue {
  private readonly ops = new Map<string, Record<string, unknown>>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private chain: Promise<void> = Promise.resolve();

  enqueue(ops: Array<Record<string, unknown>>, onError: (cause: unknown) => void): void {
    for (const op of ops) {
      // Keeping the last value per control is enough: intermediate drag
      // positions are not meaningful once the final one is committed.
      this.ops.set(`${op.op}:${op.id ?? "camera"}`, op);
    }
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush().catch(onError);
    }, DEBOUNCE_MS);
  }

  /** Drop deltas from a lesson that is being closed or unmounted. */
  clear(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    this.ops.clear();
  }

  private async flush(): Promise<void> {
    const ops = [...this.ops.values()];
    this.ops.clear();
    if (ops.length === 0) return;

    // The chain is the authoritative serialiser: a second burst only reads
    // the store after the first one's response has been applied.
    const task = this.chain.then(async () => {
      const conversation = useAppStore.getState().conversationId;
      const current = useAppStore.getState().world;
      if (!conversation || !current) return;

      const send = async (base: World): Promise<boolean> => {
        try {
          const response = await worldService.applyDelta(base.id, {
            type: "world_delta",
            worldId: base.id,
            revision: base.revision + 1,
            source: "user",
            ops,
          } as never);
          if (response?.world) useAppStore.getState().setWorld(response.world);
          return true;
        } catch (cause) {
          // A concurrent agent delta can win the revision race. That is a real
          // conflict: reload the authoritative revision and retry exactly once.
          if (cause instanceof ApiError && cause.status === 409) return false;
          throw cause;
        }
      };

      let applied = await send(current);
      if (!applied) {
        log("stage", "conflicto de revisión; recargando mundo y reintentando");
        const fresh = await getWorld(conversation);
        if (!fresh || useAppStore.getState().conversationId !== conversation) return;
        applied = await send(fresh);
      }
      if (!applied) {
        throw new Error("Conflicto de revisión al guardar el cambio en la escena");
      }
    });
    this.chain = task.then(() => undefined, () => undefined);
    await task;
  }
}
