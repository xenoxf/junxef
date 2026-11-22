import { useCallback, useEffect, useRef, useState } from "react";
import {
  authApi,
  conversationsApi,
  getWorld,
  subscribeToEvents,
  uploadSnapshot,
} from "./features/api/client";
import { createStage } from "./features/scene/create-stage";
import type { Stage } from "./features/scene/stage";
import { AudioScheduler, speakWithBrowser } from "./features/narration/audio-scheduler";
import { ComponentPalette } from "./features/components/component-palette";
import { AuthModal } from "./features/auth/auth-modal";
import { useAppStore } from "./store/useAppStore";
import "./styles.css";

const STARTERS = [
  "Enseñame a regatear como Messi, en cámara lenta",
  "Explica el entrelazamiento cuántico con una animación",
  "Muestra paso a paso cómo se deriva una función",
];

export function App() {
  const user = useAppStore((state) => state.user);
  const guest = useAppStore((state) => state.guest);
  const conversations = useAppStore((state) => state.conversations);
  const conversationId = useAppStore((state) => state.conversationId);
  const world = useAppStore((state) => state.world);
  const events = useAppStore((state) => state.events);
  const caption = useAppStore((state) => state.caption);
  const rate = useAppStore((state) => state.rate);
  const status = useAppStore((state) => state.status);
  const error = useAppStore((state) => state.error);
  const authModal = useAppStore((state) => state.authModal);

  const stageHost = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | null>(null);
  const scheduler = useRef<AudioScheduler | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    const boot = async () => {
      const state = useAppStore.getState();
      try {
        const { user: current } = await authApi.me();
        if (!active) return;
        state.setUser(current);
      } catch {
        try {
          await authApi.guest();
        } catch {
          // The interface still loads; API calls will surface a clear error.
        }
        if (active) state.setGuest(true);
      }
      try {
        const items = await conversationsApi.list();
        if (active) useAppStore.getState().setConversations(items);
      } catch {
        // Empty history is a valid state.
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

  useEffect(() => {
    stage.current?.setRate(rate);
  }, [rate]);

  const ensureConversation = useCallback(async () => {
    const state = useAppStore.getState();
    if (state.conversationId) return state.conversationId;
    const conversation = await conversationsApi.create();
    state.setConversations([conversation, ...state.conversations]);
    state.setConversation(conversation.id);
    return conversation.id;
  }, []);

  const openConversation = async (id: string) => {
    const state = useAppStore.getState();
    state.setConversation(id);
    const loaded = await getWorld(id);
    if (loaded) state.setWorld(loaded);
  };

  const launch = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    const state = useAppStore.getState();
    setBusy(true);
    state.setError(null);
    try {
      const conversationIdCurrent = await ensureConversation();
      const result = await conversationsApi.send(conversationIdCurrent, trimmed);
      state.setRun(result.runId);
      setDraft("");

      scheduler.current?.disconnect();
      const audio = new AudioScheduler(
        (text) => speakWithBrowser(text, useAppStore.getState().rate),
        () => useAppStore.getState().rate,
      );
      scheduler.current = audio;
      audio.connect(result.streamToken);

      subscribeToEvents(conversationIdCurrent, async (event) => {
        const current = useAppStore.getState();
        current.pushEvent(event);
        if (event.type === "narration") {
          audio.remember(event.segment.id, event.segment.text);
          current.setCaption(event.segment.text);
        }
        if (event.type === "world_delta") {
          const loaded = await getWorld(conversationIdCurrent);
          if (loaded) useAppStore.getState().setWorld(loaded);
        }
        if (event.type === "error") current.setError(event.message);
        if (event.type === "done") {
          useAppStore.getState().setStatus("done");
          const loaded = await getWorld(conversationIdCurrent);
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
      const state = useAppStore.getState();
      state.reset();
      try {
        await authApi.guest();
        useAppStore.getState().setGuest(true);
      } catch {
        // keep the interface usable
      }
    }
  };

  const steps = events.filter((event) => event.type === "step");
  const segments = world?.narration ?? [];
  const currentGoal = conversations.find((item) => item.id === conversationId)?.lastGoal;

  return (
    <div className="shell">
      <aside className="rail" aria-label="Lecciones">
        <div className="rail-mark" translate="no">junxef</div>
        <button className="new-lesson" onClick={() => { useAppStore.getState().resetSession(); void ensureConversation(); }}>
          Nueva lección
        </button>
        <nav className="lesson-list" aria-label="Historial">
          {conversations.length === 0 ? (
            <p className="rail-empty">Tus lecciones aparecerán aquí.</p>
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
        <div className="rail-foot">
          {user ? (
            <>
              <span className="account-name">{user.name ?? user.email}</span>
              <button className="text-action" onClick={() => void logout()}>Salir</button>
            </>
          ) : (
            <button className="text-action primary" onClick={() => useAppStore.getState().openAuth("login")}>
              Entrar
            </button>
          )}
        </div>
      </aside>

      <main className="workspace" id="main">
        <header className="workspace-head">
          <h1>{currentGoal ?? "Aprende viendo"}</h1>
          <span className="status-dot" data-status={status}>{status}</span>
        </header>

        <div className="workspace-body">
          <section className="thread" aria-label="Proceso del profesor">
            {steps.length === 0 && (
              <div className="thread-empty">
                <p>Escribe lo que quieres aprender. El profesor dibujará la respuesta mientras la explica.</p>
                <div className="starters">
                  {STARTERS.map((starter) => (
                    <button key={starter} onClick={() => void launch(starter)}>{starter}</button>
                  ))}
                </div>
                {guest && !user && (
                  <p className="guest-note">
                    Puedes seguir como invitado. Entra para guardar tus lecciones.
                    <button className="inline-action" onClick={() => useAppStore.getState().openAuth("register")}>
                      Crear cuenta
                    </button>
                  </p>
                )}
              </div>
            )}

            {steps.length > 0 && (
              <ol className="beat-list">
                {steps.map((step) =>
                  step.type === "step" ? (
                    <li key={`${step.index}-${step.call.callId}`} className={step.result.ok ? "beat" : "beat is-failed"}>
                      <span className="beat-mode">{step.mode}</span>
                      <code className="beat-tool">{step.call.name}</code>
                      <span className="beat-mark" aria-hidden="true">{step.result.ok ? "✓" : "!"}</span>
                    </li>
                  ) : null,
                )}
              </ol>
            )}
            {error && <p className="thread-error" role="alert" aria-live="polite">{error} Revisa tu conexión e inténtalo de nuevo.</p>}
          </section>

          <section className="stage-column" aria-label="Escena animada">
            <div className="stage" ref={stageHost} />
            <div className="timeline" aria-label="Narración">
              {segments.length === 0 ? (
                <span className="timeline-empty">La narración aparecerá aquí.</span>
              ) : (
                segments.map((segment, index) => (
                  <button
                    key={segment.id}
                    className="timeline-beat"
                    onClick={() => useAppStore.getState().setCaption(segment.text)}
                  >
                    <span className="timeline-index">
                      {new Intl.NumberFormat("es", { minimumIntegerDigits: 2 }).format(index + 1)}
                    </span>
                    <span className="timeline-text">{segment.text}</span>
                  </button>
                ))
              )}
            </div>
            <p className="caption" aria-live="polite">{caption}</p>
          </section>
        </div>

        <div className="composer-area">
          <ComponentPalette onPick={(name) => void launch(`Usa el componente ${name} para explicar el tema y anime sus partes.`)} />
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
            <button type="submit" disabled={busy}>{busy ? "Explicando…" : "Explicar"}</button>
            <button type="button" className="composer-util" onClick={() => useAppStore.getState().setRate(rate === 1 ? 0.35 : 1)}>
              {rate}×
            </button>
            <button type="button" className="composer-util" onClick={() => void launch("Repite la explicación anterior, más despacio y acércate al detalle")}>
              Repetir despacio
            </button>
            <button type="button" className="composer-util" onClick={() => {
              const current = useAppStore.getState().world;
              if (!current || !stage.current) return;
              void stage.current.capture().then((dataUrl) =>
                uploadSnapshot(current.id, {
                  dataUrl,
                  width: current.viewport.width,
                  height: current.viewport.height,
                  capturedAt: new Date().toISOString(),
                }),
              );
            }}>
              Capturar
            </button>
          </form>
        </div>
      </main>

      {authModal && <AuthModal mode={authModal} />}
    </div>
  );
}
