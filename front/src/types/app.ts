import type { Conversation } from "./conversation";
import type { User } from "./auth";

export type RunStatus = "idle" | "starting" | "running" | "done" | "error";

/** Result of the one-time boot request (session + lesson history). */
export interface BootResult {
  user: User | null;
  guestCreated: boolean;
  items: Conversation[];
  error: string | null;
  historyError: string | null;
}
