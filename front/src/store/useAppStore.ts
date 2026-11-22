import { create } from "zustand";
import type { RealtimeEvent, World } from "@junxef/shared";

export type RunStatus = "idle" | "starting" | "running" | "done" | "error";

interface AppState {
  sessionId: string | null;
  conversationId: string | null;
  runId: string | null;
  world: World | null;
  status: RunStatus;
  events: RealtimeEvent[];
  caption: string;
  rate: number;
  error: string | null;
  setSession: (sessionId: string, conversationId: string) => void;
  setRun: (runId: string) => void;
  setWorld: (world: World) => void;
  setStatus: (status: RunStatus) => void;
  pushEvent: (event: RealtimeEvent) => void;
  setCaption: (caption: string) => void;
  setRate: (rate: number) => void;
  setError: (error: string | null) => void;
  reset: () => void;
}

export const useAppStore = create<AppState>((set) => ({
  sessionId: null,
  conversationId: null,
  runId: null,
  world: null,
  status: "idle",
  events: [],
  caption: "",
  rate: 1,
  error: null,
  setSession: (sessionId, conversationId) => set({ sessionId, conversationId }),
  setRun: (runId) => set({ runId, status: "running", events: [], caption: "", error: null }),
  setWorld: (world) => set({ world }),
  setStatus: (status) => set({ status }),
  pushEvent: (event) => set((state) => ({ events: [...state.events, event].slice(-200) })),
  setCaption: (caption) => set({ caption }),
  setRate: (rate) => set({ rate }),
  setError: (error) => set({ error }),
  reset: () => set({ sessionId: null, conversationId: null, runId: null, world: null, status: "idle", events: [], caption: "", error: null }),
}));
