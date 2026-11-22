import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  authApi,
  conversationsApi,
  getWorld,
  subscribeToEvents,
  uploadSnapshot,
  type UserSession,
} from "./features/api/client";
import { createStage } from "./features/scene/create-stage";
import type { Stage } from "./features/scene/stage";
import { AudioScheduler, speakWithBrowser } from "./features/narration/audio-scheduler";
import { ComponentPalette } from "./features/components/component-palette";
import { useAppStore } from "./store/useAppStore";
import "./styles.css";

const SUGGESTIONS = [
  "Quiero aprender a regatear como Messi",
  "Explícame el entrelazamiento cuántico",
  "¿Cómo se deriva una función?",
];

export function App() {
  const navigate = useNavigate();
  const store = useAppStore();
  const stageHost = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | null>(null);
  const scheduler = useRef<AudioScheduler | null>(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [sessions, setSessions] = useState<UserSession[]>([]);
  const [showSessions, setShowSessions] = useState(false);

  useEffect(() => {
    let active = true;
    const boot = async () => {
      try {
        const { user } = await authApi.me();
        if (!active) return;
        store.setUser(user);
        const conversations = await conversationsApi.list();
        if (active) store.setConversations(conversations);
      } catch {
        if (active) {
          store.setAuthChecked(true);
          navigate("/login", { replace: true });
        }
      }
    };
    void boot();
    return () => {
      active = false;
    };
  }, [navigate, store]);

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
      const world = useAppStore.getState().world;
      if (world) created.render(world);
    });
    return () => {
      cancelled = true;
      instance?.destroy();
      stage.current = null;
    };
  }, []);

  useEffect(() => {
    if (store.world) stage.current?.render(store.world);
  }, [store.world]);

  useEffect(() => {
    stage.current?.setRate(store.rate);
  }, [store.rate]);

  const ensureConversation = useCallback(async () => {
    if (store.conversationId) return store.conversationId;
    const conversation = await conversationsApi.create("Nueva lección");
    store.setConversations([conversation, ...store.conversations]);
    store.setConversation(conversation.id);
    return conversation.id;
  }, [store]);

  const openConversation = useCallback(
    async (id: string) => {
      store.setConversation(id);
      const world = await getWorld(id);
      if (world) store.setWorld(world);
    },
    [store],
  );

  const launch = useCallback(
    async (text: string) => {
      if (!text.trim() || busy) return;
      setBusy(true);
      store.setError(null);
      try {
        const conversationId = await ensureConversation();
        const result = await conversationsApi.send(conversationId, text);
        store.setRun(result.runId);

        scheduler.current?.disconnect();
        const audio = new AudioScheduler(
          (fallbackText) => speakWithBrowser(fallbackText, store.rate),
          () => store.rate,
        );
        scheduler.current = audio;
        audio.connect(result.streamToken);

        subscribeToEvents(conversationId, async (event) => {
          store.pushEvent(event);
          if (event.type === "narration") {
            audio.remember(event.segment.id, event.segment.text);
            store.setCaption(event.segment.text);
          }
          if (event.type === "world_delta") {
            const world = await getWorld(conversationId);
            if (world) store.setWorld(world);
          }
          if (event.type === "error") store.setError(event.message);
          if (event.type === "done") {
            store.setStatus("done");
            const world = await getWorld(conversationId);
            if (world) store.setWorld(world);
          }
        });
      } catch (error) {
        store.setError(error instanceof Error ? error.message : String(error));
      } finally {
        setBusy(false);
      }
    },
    [busy, ensureConversation, store],
  );

  const logout = async () => {
    try {
      await authApi.logout();
    } finally {
      store.reset();
      navigate("/", { replace: true });
    }
  };

  const toggleSessions = async () => {
    if (!showSessions) {
      const result = await authApi.sessions();
      setSessions(result.sessions);
    }
    setShowSessions(!showSessions);
  };

  const capture = async () => {
    if (!store.world) return;
    const dataUrl = await stage.current?.capture();
    if (!dataUrl) return;
    await uploadSnapshot(store.world.id, {
      dataUrl,
      width: store.world.viewport.width,
      height: store.world.viewport.height,
      capturedAt: new Date().toISOString(),
    });
  };

  const stepEvents = store.events.filter((event) => event.type === "step");

  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">junxef</span>
        <span className="tagline">aprende viendo, no leyendo</span>
        <span className="user-chip">{store.user?.name ?? store.user?.email}</span>
        <button className="topbar-button" onClick={() => void toggleSessions()}>Sesiones</button>
        <button className="topbar-button" onClick={() => void logout()}>Salir</button>
      </header>

      {showSessions && (
        <div className="sessions-panel">
          <strong>Sesiones activas</strong>
          {sessions.map((session) => (
            <div key={session.id}>
              <span>{new Date(session.createdAt).toLocaleString()}</span>
              {session.id !== undefined && (
                <button
                  onClick={async () => {
                    await authApi.revokeSession(session.id);
                    setSessions((current) => current.filter((item) => item.id !== session.id));
                  }}
                >
                  Cerrar
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      <main className="layout">
        <section className="chat-panel">
          <div className="panel-title">Mis lecciones</div>
          <div className="conversation-list">
            <button onClick={() => { store.resetSession(); void ensureConversation(); }}>+ Nueva lección</button>
            {store.conversations.map((conversation) => (
              <button
                key={conversation.id}
                className={conversation.id === store.conversationId ? "active" : ""}
                onClick={() => void openConversation(conversation.id)}
              >
                {conversation.lastGoal ?? "Lección sin título"}
              </button>
            ))}
          </div>

          <ComponentPalette
            onPick={(name) => void launch(`Usa el componente ${name} para explicar el tema y anime sus partes.`)}
          />

          <div className="messages">
            {store.events.length === 0 && (
              <div className="empty">
                <p>¿Qué quieres aprender hoy?</p>
                <div className="suggestions">
                  {SUGGESTIONS.map((suggestion) => (
                    <button key={suggestion} onClick={() => void launch(suggestion)}>{suggestion}</button>
                  ))}
                </div>
              </div>
            )}
            {stepEvents.map((event) =>
              event.type === "step" ? (
                <div className="agent-step" key={`${event.index}-${event.call.callId}`}>
                  <span className="mode">{event.mode}</span>
                  <code>{event.call.name}</code>
                  <span className={event.result.ok ? "ok" : "fail"}>{event.result.ok ? "✓" : "✗"}</span>
                </div>
              ) : null,
            )}
            {store.error && <div className="error">{store.error}</div>}
          </div>

          <form
            className="composer"
            onSubmit={(event) => {
              event.preventDefault();
              void launch(input);
            }}
          >
            <input
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Ej: quiero aprender a regatear como Messi…"
              aria-label="Mensaje"
            />
            <button type="submit" disabled={busy}>{busy ? "…" : "Enviar"}</button>
          </form>
        </section>

        <section className="stage-panel">
          <div className="stage-frame" ref={stageHost} />
          <div className="captions">{store.caption}</div>
          <div className="controls">
            <button onClick={() => store.setRate(store.rate === 1 ? 0.35 : 1)}>Velocidad {store.rate}×</button>
            <button onClick={() => { store.setRate(0.35); void launch("Repite la lección anterior, pero más despacio y acércate al detalle"); }}>
              Repetir despacio
            </button>
            <button onClick={() => void capture()}>Capturar escena</button>
            <span className="revision">rev {store.world?.revision ?? 0}</span>
          </div>
        </section>
      </main>
    </div>
  );
}
