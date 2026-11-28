import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { randomUUID } from "node:crypto";
import type { FoundryEvent, FoundryState } from "./types.js";
import { emptyState } from "./types.js";

export interface Store {
  path: string;
  state: FoundryState;
  save(): Promise<void>;
  emit(type: FoundryEvent["type"], message: string, ids?: { runId?: string; taskId?: string }): FoundryEvent;
}

export const openStore = async (repoRoot: string, mission?: string): Promise<Store> => {
  const path = join(repoRoot, ".foundry", "state.json");
  let state: FoundryState = emptyState(mission);
  try {
    const raw = await readFile(path, "utf8");
    state = JSON.parse(raw) as FoundryState;
    if (mission) state.mission = mission;
  } catch {
    state = emptyState(mission);
  }
  const store: Store = {
    path,
    state,
    async save() {
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, `${JSON.stringify(store.state, null, 2)}\n`, "utf8");
    },
    emit(type, message, ids) {
      const event: FoundryEvent = {
        id: `evt_${randomUUID().replaceAll("-", "").slice(0, 12)}`,
        at: new Date().toISOString(),
        type,
        message,
        ...ids,
      };
      store.state.events.push(event);
      return event;
    },
  };
  return store;
};
