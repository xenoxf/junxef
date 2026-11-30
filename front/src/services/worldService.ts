import type { World, WorldDelta } from "@junxef/shared";
import { request } from "./client";
import { conversationService } from "./conversationService";
import type { ApplyDeltaResult, SnapshotUpload } from "../types/world";

/** Reads/writes the animated scene and uploads agent snapshots. */
export async function getWorld(conversationId: string): Promise<World | null> {
  const data = await conversationService.get(conversationId);
  return data.world;
}

export const worldService = {
  get: getWorld,
  applyDelta: (worldId: string, delta: WorldDelta) =>
    request<ApplyDeltaResult>(`/worlds/${worldId}/deltas`, {
      method: "POST",
      body: JSON.stringify(delta),
    }),
  uploadSnapshot: async (worldId: string, snapshot: SnapshotUpload): Promise<void> => {
    await request(`/worlds/${worldId}/snapshot`, {
      method: "POST",
      body: JSON.stringify(snapshot),
    });
  },
};
