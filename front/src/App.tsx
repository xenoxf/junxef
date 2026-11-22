import { useCallback, useEffect, useRef, useState } from "react";
import {
  createConversation,
  createSession,
  getWorld,
  sendMessage,
  subscribeToEvents,
  uploadSnapshot,
} from "./features/api/client";
import { ComponentPalette } from "./features/components/component-palette";
import { createStage } from "./features/scene/create-stage";
import type { Stage } from "./features/scene/stage";
import { AudioScheduler, speakWithBrowser } from "./features/narration/audio-scheduler";
import { useAppStore } from "./store/useAppStore";
import "./styles.css";

const SUGGESTIONS = [
  "Quiero aprender a regatear como Messi",
  "Explícame el entrelazamiento cuántico",
  "¿Cómo se deriva una función?",
];

export function App() {
  const store = useAppStore();
  const stageHost = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | null>(null);
  const scheduler = useRef<AudioScheduler | null>(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!stageHost.current) return;
    const instance = createStage("svg");
    instance.mount(stageHost.current);
    stage.current = instance;
    return () => {
      instance.destroy();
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
    if (store.sessionId && store.conversationId) {
      return { sessionId: store.sessionId, conversationId: store.conversationId };
    }
    const session = await createSession();
    const conversation = await createConversation(session.id, "Lección");
    store.setSession(session.id, conversation.id);
    return { sessionId: session.id, conversationId: conversation.id };
  }, [store]);

  const launch = useCallback(
    async (text: string) => {
      if (!text.trim() || busy) return;
      setBusy(true);
      store.setError(null);
      try {
        const { conversationId } = await ensureConversation();
        const result = await sendMessage(conversationId, text);
        store.setRun(result.runId);
        setInput("");

        const disconnect = scheduler.current?.disconnect();
        void disconnect;
        const audio = new AudioScheduler(
          (fallbackText) => speakWithBrowser(fallbackText, store.rate),
          () => store.rate,
        );
        scheduler.current = audio;
        audio.connect(result.runId);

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

  const capture = async (): Promise<void> => {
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
        <div className="brand">junxef</div>
        <div className="tagline">aprende viendo, no leyendo</div>
        <div className="status">{store.status}</div>
      </header>

      <main className="layout">
        <section className="chat-panel">
          <div className="panel-title">Profesor visual</div>
          <ComponentPalette
            onPick={(name) =>
              void launch(`Usa el componente ${name} para explicar el tema y anime sus partes.`)
            }
          />
          <div className="messages">
            {store.events.length === 0 && (
              <div className="empty">
                <p>¿Qué quieres aprender hoy?</p>
                <div className="suggestions">
                  {SUGGESTIONS.map((suggestion) => (
                    <button key={suggestion} onClick={() => void launch(suggestion)}>
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {stepEvents.map((event) =>
              event.type === "step" ? (
                <div className="agent-step" key={`${event.index}-${event.call.callId}`}>
                  <span className="mode">{event.mode}</span>
                  <code>{event.call.name}</code>
                  <span className={event.result.ok ? "ok" : "fail"}>
                    {event.result.ok ? "✓" : "✗"}
                  </span>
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
            <button type="submit" disabled={busy}>
              {busy ? "…" : "Enviar"}
            </button>
          </form>
        </section>

        <section className="stage-panel">
          <div className="stage-frame" ref={stageHost} />
          <div className="captions">{store.caption}</div>
          <div className="controls">
            <button onClick={() => store.setRate(store.rate === 1 ? 0.35 : 1)}>
              Velocidad {store.rate}×
            </button>
            <button
              onClick={() => {
                store.setRate(0.35);
                void launch("Repite la lección anterior, pero más despacio y acércate al detalle");
              }}
            >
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
