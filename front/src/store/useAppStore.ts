import { create } from "zustand";
import { log } from "../debug/log";
import type { RealtimeEvent, World } from "@junxef/shared";
import type { Conversation, User } from "../api/client";

export type RunStatus = "idle" | "starting" | "running" | "done" | "error";
export type AuthMode = "login" | "register" | "reset";
export type Theme = "light" | "dark";

const THEME_KEY = "junxef-theme";

function initialTheme(): Theme {
  try {
    if (typeof window === "undefined") return "dark";
    const saved = window.localStorage.getItem(THEME_KEY);
    if (saved === "light" || saved === "dark") return saved;
    return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  } catch {
    return "dark";
  }
}

function applyTheme(theme: Theme): void {
  try {
    if (typeof document === "undefined") return;
    document.documentElement.dataset.theme = theme;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", theme === "dark" ? "#000000" : "#ffffff");
  } catch {
    // theming is cosmetic; the interface still works
  }
}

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
  theme: Theme;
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
  setTheme: (theme: Theme) => void;
  setError: (error: string | null) => void;
  resetSession: () => void;
  reset: () => void;
}

const startupTheme = initialTheme();
applyTheme(startupTheme);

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
  theme: startupTheme,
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
  setTheme: (theme) => {
    log("tema", `aplicando ${theme}`);
    applyTheme(theme);
    try {
      window.localStorage.setItem(THEME_KEY, theme);
    } catch {
      // persistence is optional
    }
    set({ theme });
  },
  // A failed run never emits `done`, so the status has to leave `running`
  // here or the composer stays disabled and the header reads "Creando escena…".
  setError: (error) => set((state) => ({ error, status: error ? "error" : state.status })),
  resetSession: () => set({ conversationId: null, runId: null, world: null, status: "idle", events: [], caption: "", error: null }),
  reset: () => set((state) => ({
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
    theme: state.theme,
    error: null,
  })),
}));
