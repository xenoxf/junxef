import { useEffect, useRef, useState } from "react";
import {
  authApi,
  conversationsApi,
  getWorld,
  subscribeToEvents,
} from "./features/api/client";
import { createStage } from "./features/scene/create-stage";
import type { Stage } from "./features/scene/stage";
import { AudioScheduler, speakWithBrowser } from "./features/narration/audio-scheduler";
import { AuthModal } from "./features/auth/auth-modal";
import { useAppStore } from "./store/useAppStore";
import "./styles.css";

export function App() {
  const user = useAppStore((state) => state.user);
  const guest = useAppStore((state) => state.guest);
  const conversations = useAppStore((state) => state.conversations);
  const conversationId = useAppStore((state) => state.conversationId);
  const world = useAppStore((state) => state.world);
  const caption = useAppStore((state) => state.caption);
  const error = useAppStore((state) => state.error);
  const authModal = useAppStore((state) => state.authModal);

  const [sidebarOpen, setSidebarOpen] = useState(() => window.innerWidth > 900);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const stageHost = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | null>(null);
  const scheduler = useRef<AudioScheduler | null>(null);

  useEffect(() => {
    let active = true;
    const boot = async () => {
      const state = useAppStore.getState();
      try {
        const { user: current } = await authApi.me();
        if (active) state.setUser(current);
      } catch {
        try {
          await authApi.guest();
        } catch {
          // the interface still loads; API calls report the problem
        }
        if (active) state.setGuest(true);
      }
      try {
        const items = await conversationsApi.list();
        if (active) useAppStore.getState().setConversations(items);
      } catch {
        // empty history is a valid state
      }
    };
    void boot();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let instance: Stage | null = null;
    void createStage("svg").then((created) => {
      if (cancelled) {
        created.destroy();
        return;
      }
      instance = created;
      stage.current = created;
      if (stageHost.current) created.mount(stageHost.current);
      const current = useAppStore.getState().world;
      if (current) created.render(current);
    });
    return () => {
      cancelled = true;
      instance?.destroy();
      stage.current = null;
    };
  }, []);

  useEffect(() => {
    if (world) stage.current?.render(world);
  }, [world]);

  const ensureConversation = async (): Promise<string> => {
    const state = useAppStore.getState();
    if (state.conversationId) return state.conversationId;
    const conversation = await conversationsApi.create();
    state.setConversations([conversation, ...state.conversations]);
    state.setConversation(conversation.id);
    return conversation.id;
  };

  const openConversation = async (id: string) => {
    const state = useAppStore.getState();
    state.setConversation(id);
    const loaded = await getWorld(id);
    if (loaded) state.setWorld(loaded);
    if (window.innerWidth <= 900) setSidebarOpen(false);
  };

  const launch = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    const state = useAppStore.getState();
    setBusy(true);
    state.setError(null);
    try {
      const id = await ensureConversation();
      const result = await conversationsApi.send(id, trimmed);
      state.setRun(result.runId);
      setDraft("");

      scheduler.current?.disconnect();
      const audio = new AudioScheduler(
        (value) => speakWithBrowser(value, useAppStore.getState().rate),
        () => useAppStore.getState().rate,
      );
      scheduler.current = audio;
      audio.connect(result.streamToken);

      subscribeToEvents(id, async (event) => {
        const current = useAppStore.getState();
        current.pushEvent(event);
        if (event.type === "narration") {
          audio.remember(event.segment.id, event.segment.text);
          current.setCaption(event.segment.text);
        }
        if (event.type === "world_delta") {
          const loaded = await getWorld(id);
          if (loaded) useAppStore.getState().setWorld(loaded);
        }
        if (event.type === "error") current.setError(event.message);
        if (event.type === "done") {
          useAppStore.getState().setStatus("done");
          const loaded = await getWorld(id);
          if (loaded) useAppStore.getState().setWorld(loaded);
        }
      });
    } catch (cause) {
      state.setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    try {
      await authApi.logout();
    } finally {
      useAppStore.getState().reset();
      try {
        await authApi.guest();
        useAppStore.getState().setGuest(true);
      } catch {
        // keep the interface usable
      }
    }
  };

  return (
    <div className={sidebarOpen ? "app-shell" : "app-shell sidebar-closed"}>
      <aside className="sidebar" aria-label="Lecciones">
        <div className="sidebar-head">
          <span className="brand" translate="no">junxef</span>
          <button
            className="icon-button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Cerrar menú"
          >
            <span aria-hidden="true">‹</span>
          </button>
        </div>

        <button
          className="new-lesson"
          onClick={() => {
            useAppStore.getState().resetSession();
            void ensureConversation();
          }}
        >
          Nueva lección
        </button>

        <nav className="lesson-list" aria-label="Historial">
          {conversations.length === 0 ? (
            <p className="sidebar-empty">Tus lecciones aparecerán aquí.</p>
          ) : (
            conversations.map((conversation) => (
              <button
                key={conversation.id}
                className={conversation.id === conversationId ? "lesson-item is-active" : "lesson-item"}
                onClick={() => void openConversation(conversation.id)}
              >
                <span>{conversation.lastGoal ?? "Lección nueva"}</span>
              </button>
            ))
          )}
        </nav>

        <div className="sidebar-foot">
          {user ? (
            <>
              <span className="account-name">{user.name ?? user.email}</span>
              <button className="ghost-button" onClick={() => void logout()}>Salir</button>
            </>
          ) : (
            <button
              className="ghost-button"
              onClick={() => useAppStore.getState().openAuth("login")}
            >
              {guest ? "Entrar" : "Iniciar sesión"}
            </button>
          )}
        </div>
      </aside>

      <main className="space" id="main">
        <button
          className="sidebar-open icon-button"
          onClick={() => setSidebarOpen(true)}
          aria-label="Abrir menú"
        >
          <span aria-hidden="true">›</span>
        </button>

        <div className="starfield" aria-hidden="true" />

        <div className="stage-frame" ref={stageHost} />

        {caption && <p className="space-caption" aria-live="polite">{caption}</p>}

        {error && (
          <p className="space-error" role="alert" aria-live="polite">
            {error} Revisa tu conexión e inténtalo de nuevo.
          </p>
        )}

        <form
          className="composer"
          onSubmit={(event) => {
            event.preventDefault();
            void launch(draft);
          }}
        >
          <label className="sr-only" htmlFor="lesson-input">Mensaje</label>
          <input
            id="lesson-input"
            name="message"
            autoComplete="off"
            spellCheck={false}
            placeholder="¿Qué quieres aprender hoy?…"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <button type="submit" disabled={busy}>{busy ? "…" : "Enviar"}</button>
        </form>
      </main>

      {authModal && <AuthModal mode={authModal} />}
    </div>
  );
}
