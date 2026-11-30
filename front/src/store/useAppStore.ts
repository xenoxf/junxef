import { create } from "zustand";
import type { RealtimeEvent, World } from "@junxef/shared";
import type { AuthMode, User } from "../types/auth";
import type { Conversation } from "../types/conversation";
import type { RunStatus } from "../types/app";

export type { AuthMode, RunStatus };

interface AppState {
  user: User | null;
  guest: boolean;
  authChecked: boolean;
  authModal: AuthMode | null;
  conversations: Conversation[];
  conversationId: string | null;
  runId: string | null;
  /** Last SSE id seen for this conversation. Event ids are global, so this
   * must be discarded together with any conversation change. */
  eventCursor: string | undefined;
  world: World | null;
  status: RunStatus;
  events: RealtimeEvent[];
  caption: string;
  rate: number;
  theme: "light";
  error: string | null;
  setUser: (user: User | null) => void;
  setGuest: (guest: boolean) => void;
  setAuthChecked: (checked: boolean) => void;
  openAuth: (mode: AuthMode) => void;
  closeAuth: () => void;
  setConversations: (conversations: Conversation[]) => void;
  setConversation: (id: string) => void;
  setEventCursor: (cursor: string | undefined) => void;
  setRun: (runId: string) => void;
  setWorld: (world: World) => void;
  setStatus: (status: RunStatus) => void;
  pushEvent: (event: RealtimeEvent) => void;
  setCaption: (caption: string) => void;
  setRate: (rate: number) => void;
  setError: (error: string | null) => void;
  resetSession: () => void;
  reset: () => void;
}

export const useAppStore = create<AppState>((set) => ({
  user: null,
  guest: false,
  authChecked: false,
  authModal: null,
  conversations: [],
  conversationId: null,
  runId: null,
  eventCursor: undefined,
  world: null,
  status: "idle",
  events: [],
  caption: "",
  rate: 1,
  theme: "light",
  error: null,
  setUser: (user) => set({ user, guest: false, authChecked: true, authModal: null }),
  setGuest: (guest) => set({ guest, authChecked: true }),
  setAuthChecked: (authChecked) => set({ authChecked }),
  openAuth: (authModal) => set({ authModal }),
  closeAuth: () => set({ authModal: null }),
  setConversations: (conversations) => set({ conversations }),
  // Event ids are global to the whole server. Keeping the cursor of a previous
  // lesson would filter out every event of the newly opened conversation and
  // leave the UI stuck in "Creando escena…". Everything tied to a run is
  // cleared here so this is safe no matter which caller switches lessons.
  setConversation: (conversationId) => set({
    conversationId,
    eventCursor: undefined,
    runId: null,
    world: null,
    status: "idle",
    events: [],
    caption: "",
    error: null,
  }),
  setEventCursor: (eventCursor) => set({ eventCursor }),
  setRun: (runId) => set({ runId, status: "running", events: [], caption: "", error: null }),
  setWorld: (world) => set({ world }),
  // A terminal status means there is no run to retry/join any more.
  setStatus: (status) => set((state) => ({
    status,
    runId: status === "done" || status === "error" ? null : state.runId,
  })),
  pushEvent: (event) => set((state) => ({ events: [...state.events, event].slice(-200) })),
  setCaption: (caption) => set({ caption }),
  setRate: (rate) => set({ rate }),
  // A failed run never emits `done`, so the status has to leave `running`
  // here or the composer stays disabled and the header reads "Creando escena…".
  // Clearing the message must restore a coherent status as well, otherwise the
  // header keeps reading "Error" after a successful retry.
  setError: (error) => set((state) => {
    if (error) return { error, status: "error" as const, runId: null };
    if (!state.error) return { error: null };
    return { error: null, status: state.world ? "done" as const : "idle" as const, runId: null };
  }),
  resetSession: () => set({ conversationId: null, runId: null, eventCursor: undefined, world: null, status: "idle", events: [], caption: "", error: null }),
  reset: () => set(() => ({
    user: null,
    guest: false,
    authChecked: false,
    authModal: null,
    conversations: [],
    conversationId: null,
    runId: null,
    eventCursor: undefined,
    world: null,
    status: "idle",
    events: [],
    caption: "",
    rate: 1,
    theme: "light",
    error: null,
  })),
}));

/** True while a run is starting/running or still registered after a send.
 * Used to prevent a retry from launching a second concurrent run. Terminal
 * statuses clear `runId`, so a completed/failed lesson is not blocked. */
export function hasActiveRun(status: RunStatus, runId: string | null): boolean {
  return status === "starting" || status === "running" || runId !== null;
}
