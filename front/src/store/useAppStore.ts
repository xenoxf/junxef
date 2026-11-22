import { create } from "zustand";
import type { RealtimeEvent, World } from "@junxef/shared";
import type { Conversation, User } from "../features/api/client";

export type RunStatus = "idle" | "starting" | "running" | "done" | "error";

interface AppState {
  user: User | null;
  authChecked: boolean;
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
  setAuthChecked: (checked: boolean) => void;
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
  authChecked: false,
  conversations: [],
  conversationId: null,
  runId: null,
  world: null,
  status: "idle",
  events: [],
  caption: "",
  rate: 1,
  error: null,
  setUser: (user) => set({ user, authChecked: true }),
  setAuthChecked: (authChecked) => set({ authChecked }),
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
    user: null, authChecked: false, conversations: [], conversationId: null, runId: null, world: null,
    status: "idle", events: [], caption: "", rate: 1, error: null,
  }),
}));
