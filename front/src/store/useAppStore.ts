import { create } from "zustand";
import type { RealtimeEvent, World } from "@junxef/shared";
import type { Conversation, User } from "../features/api/client";

export type RunStatus = "idle" | "starting" | "running" | "done" | "error";
export type AuthMode = "login" | "register" | "reset";

interface AppState {
  user: User | null;
  guest: boolean;
  authChecked: boolean;
  authModal: AuthMode | null;
  conversations: Conversation[];
  conversationId: string | null;
  runId: string | null;
  world: World | null;
  status: RunStatus;
  events: RealtimeEvent[];
  caption: string;
  rate: number;
  error: string | null;
  setUser: (user: User | null) => void;
  setGuest: (guest: boolean) => void;
  setAuthChecked: (checked: boolean) => void;
  openAuth: (mode: AuthMode) => void;
  closeAuth: () => void;
  setConversations: (conversations: Conversation[]) => void;
  setConversation: (id: string) => void;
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
  world: null,
  status: "idle",
  events: [],
  caption: "",
  rate: 1,
  error: null,
  setUser: (user) => set({ user, guest: false, authChecked: true, authModal: null }),
  setGuest: (guest) => set({ guest, authChecked: true }),
  setAuthChecked: (authChecked) => set({ authChecked }),
  openAuth: (authModal) => set({ authModal }),
  closeAuth: () => set({ authModal: null }),
  setConversations: (conversations) => set({ conversations }),
  setConversation: (conversationId) => set({ conversationId, events: [], caption: "", world: null }),
  setRun: (runId) => set({ runId, status: "running", events: [], caption: "", error: null }),
  setWorld: (world) => set({ world }),
  setStatus: (status) => set({ status }),
  pushEvent: (event) => set((state) => ({ events: [...state.events, event].slice(-200) })),
  setCaption: (caption) => set({ caption }),
  setRate: (rate) => set({ rate }),
  setError: (error) => set({ error }),
  resetSession: () => set({ conversationId: null, runId: null, world: null, status: "idle", events: [], caption: "", error: null }),
  reset: () => set({
    user: null,
    guest: false,
    authChecked: false,
    authModal: null,
    conversations: [],
    conversationId: null,
    runId: null,
    world: null,
    status: "idle",
    events: [],
    caption: "",
    rate: 1,
    error: null,
  }),
}));
