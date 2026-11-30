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
  setStatus: (status) => set((state) => ({
    status,
    runId: status === "done" || status === "error" ? null : state.runId,
  })),
  pushEvent: (event) => set((state) => ({ events: [...state.events, event].slice(-200) })),
  setCaption: (caption) => set({ caption }),
  setRate: (rate) => set({ rate }),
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

export function hasActiveRun(status: RunStatus, runId: string | null): boolean {
  return status === "starting" || status === "running" || runId !== null;
}
