import { useEffect, useRef, useState } from "react";
import {
  authApi,
  conversationsApi,
  getWorld,
  subscribeToEvents,
  uploadSnapshot,
} from "./features/api/client";
import { createStage } from "./features/scene/create-stage";
import { isPiperWebEnabled, setPiperWebEnabled } from "./features/narration/piper-web";
import { worldApi } from "./features/api/client";
import type { Stage } from "./features/scene/stage";
import type { WordTiming } from "@junxef/shared";
import { AudioScheduler } from "./features/narration/audio-scheduler";
import { AuthModal } from "./features/auth/auth-modal";
import {
  AddIcon,
  CloseIcon,
  DarkModeIcon,
  LessonIcon,
  LightModeIcon,
  MenuIcon,
  PauseIcon,
  PersonIcon,
  PlayIcon,
  SendIcon,
  SpeedIcon,
} from "./features/ui/icons";
import { log, logDev, logError } from "./features/debug/log";
import { useAppStore } from "./store/useAppStore";
import "./styles.css";

const SPEEDS = [1, 1.25, 1.5];
const errorMessage = (cause: unknown): string => cause instanceof Error ? cause.message : String(cause);
const formatTime = (ms: number): string => {
  const total = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
};

export function App() {
  const user = useAppStore((state) => state.user);
  const guest = useAppStore((state) => state.guest);
  const conversations = useAppStore((state) => state.conversations);
  const conversationId = useAppStore((state) => state.conversationId);
  const world = useAppStore((state) => state.world);
  const caption = useAppStore((state) => state.caption);
  const error = useAppStore((state) => state.error);
  const status = useAppStore((state) => state.status);
  const authModal = useAppStore((state) => state.authModal);
  const rate = useAppStore((state) => state.rate);
  const theme = useAppStore((state) => state.theme);
  const events = useAppStore((state) => state.events);

  const [sidebarOpen, setSidebarOpen] = useState(() => window.innerWidth > 900);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [playhead, setPlayhead] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playing, setPlaying] = useState(false);
  const stageHost = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | null>(null);
  const stageKind = useRef<"svg" | "pixi">("svg");
  const tickUnsub = useRef<(() => void) | null>(null);
  const mountStageRef = useRef<(kind: "svg" | "pixi") => Promise<void>>(async () => undefined);
  const scheduler = useRef<AudioScheduler | null>(null);
  const streamClose = useRef<(() => void) | null>(null);
  const eventCursor = useRef<string | undefined>(undefined);
  const activeRunId = useRef<string | null>(null);
  const worldFetchSeq = useRef(0);
  const openSeq = useRef(0);
  const hadWorld = useRef(false);
  const triggerRef = useRef<HTMLElement | null>(null);
  const snapshotBusy = useRef(false);
  const lastUiTick = useRef(0);
  const playingRef = useRef(false);
  const [piperEnabled, setPiperEnabled] = useState(() => isPiperWebEnabled());
  const [lessonQuery, setLessonQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [selectedEntity, setSelectedEntity] = useState<{ id: string; label: string } | null>(null);
  const [wordData, setWordData] = useState<{ timings: WordTiming[]; text: string; startMs: number } | null>(null);

  const running = status === "running" || status === "starting";

  const transcript = events
    .flatMap((event) => {
      if (event.type === "narration") {
        return [{ id: event.segment.id, t: event.segment.t, text: event.segment.text }];
      }
      if (event.type === "text" && event.delta) {
        return [{ id: `${event.runId ?? "text"}-${event.delta.slice(0, 12)}`, t: 0, text: event.delta }];
      }
      return [];
    })
    .slice(-6);

  const closeStream = () => {
    streamClose.current?.();
    streamClose.current = null;
  };

  const teardownRun = () => {
    closeStream();
    scheduler.current?.disconnect();
    scheduler.current = null;
    activeRunId.current = null;
    log("run", "recursos del run liberados");
  };

  const togglePlay = () => {
    const current = stage.current;
    if (!current) return;
    if (current.isPlaying()) {
      current.pause();
    } else {
      if (current.duration() > 0 && current.time() >= current.duration() - 20) current.seek(0);
      current.play();
    }
    setPlaying(current.isPlaying());
    log("ui", current.isPlaying() ? "reproduciendo lección" : "lección en pausa");
  };

  const repeatFromHere = () => {
    const current = stage.current;
    if (!current) return;
    const active = world?.narration.find(
      (segment) => playhead >= segment.t && playhead < segment.t + (segment.durationMs ?? 0),
    );
    const from = active?.t ?? 0;
    current.seek(from);
    setPlayhead(from);
    current.play();
    setPlaying(true);
    playingRef.current = true;
    log("ui", `repitiendo explicación desde ${from} ms`);
  };

  const refreshLessons = async (): Promise<void> => {
    const items = await conversationsApi.list(lessonQuery, showArchived);
    useAppStore.getState().setConversations(items);
  };

  const renameLesson = async (id: string): Promise<void> => {
    const current = useAppStore.getState().conversations.find((item) => item.id === id);
    const title = window.prompt("Título de la lección", current?.title ?? current?.lastGoal ?? "");
    if (!title?.trim()) return;
    await conversationsApi.rename(id, title.trim());
    await refreshLessons();
  };

  const archiveLesson = async (id: string, archived: boolean): Promise<void> => {
    await conversationsApi.setArchived(id, archived);
    await refreshLessons();
  };

  const deleteLesson = async (id: string): Promise<void> => {
    if (!window.confirm("¿Eliminar esta lección y su historial?")) return;
    await conversationsApi.remove(id);
    await refreshLessons();
  };

  useEffect(() => {
    let active = true;
    log("app", "arrancando");
    const boot = async () => {
      const state = useAppStore.getState();
      try {
        const { user: current } = await authApi.me();
        log("auth", `sesión de usuario · ${current.email}`);
        if (active) state.setUser(current);
      } catch {
        log("auth", "sin sesión de usuario, probando invitado");
        try {
          await authApi.guest();
          log("auth", "sesión de invitado creada");
          if (active) state.setGuest(true);
        } catch (guestError) {
          logError("auth", "no se pudo crear sesión de invitado", guestError);
          if (active) state.setError("No se pudo conectar con el servidor. Comprueba que el backend esté en marcha.");
        }
      }
      try {
        const items = await conversationsApi.list(lessonQuery, showArchived);
        log("app", `historial cargado · ${items.length} lecciones`);
        if (active) useAppStore.getState().setConversations(items);
      } catch (cause) {
        logError("app", "no se pudo cargar el historial", cause);
      }
    };
    void boot();
    return () => {
      active = false;
      teardownRun();
      log("app", "desmontando");
    };
  }, []);

  const currentConversation = conversations.find((item) => item.id === conversationId);
  const lessonTitle = currentConversation?.title ?? currentConversation?.lastGoal ?? "Nueva lección";

  const activeWord = wordData
    ? wordData.timings.findIndex(
        (timing) =>
          playhead >= wordData.startMs + timing.startMs && playhead < wordData.startMs + timing.endMs,
      )
    : -1;

  const applyUserDelta = async (ops: Array<Record<string, unknown>>): Promise<void> => {
    const current = useAppStore.getState().world;
    if (!current) return;
    try {
      const response = await worldApi.applyDelta(current.id, {
        type: "world_delta",
        worldId: current.id,
        revision: current.revision + 1,
        source: "user",
        ops,
      } as never);
      if (response?.world) useAppStore.getState().setWorld(response.world);
    } catch (cause) {
      logError("stage", "no se pudo aplicar el cambio del usuario", cause);
    }
  };

  const handleSelect = (id: string | null): void => {
    if (!id) {
      setSelectedEntity(null);
      return;
    }
    const entity = useAppStore.getState().world?.entities[id];
    setSelectedEntity({ id, label: entity?.meta?.label ?? entity?.meta?.component ?? id });
  };

  const handleMove = (id: string, x: number, y: number): void => {
    void applyUserDelta([{ op: "entity.update", id, patch: { transform: { x, y } } }]);
  };

  const handleCamera = (x: number, y: number, zoom: number): void => {
    void applyUserDelta([{ op: "camera.set", x, y, zoom }]);
  };

  const handleExplain = (id: string): void => {
    const entity = useAppStore.getState().world?.entities[id];
    const label = entity?.meta?.label ?? entity?.meta?.component ?? id;
    void launch(`Explícame este elemento de la escena: ${label}`);
  };

  useEffect(() => {
    let cancelled = false;
    const mountStage = async (kind: "svg" | "pixi"): Promise<void> => {
      if (stageKind.current === kind && stage.current) return;
      tickUnsub.current?.();
      tickUnsub.current = null;
      stage.current?.destroy();
      stage.current = null;
      log("stage", `creando escenario ${kind}`);
      const created = await createStage(kind);
      if (cancelled) {
        created.destroy();
        return;
      }
      stage.current = created;
      stageKind.current = kind;
      if (stageHost.current) created.mount(stageHost.current);
      created.setInteraction?.({
        onSelect: handleSelect,
        onMove: handleMove,
        onCamera: handleCamera,
        onExplain: handleExplain,
      });
      tickUnsub.current = created.onTick((timeMs) => {
        scheduler.current?.sync(timeMs, created.isPlaying());
        const now = performance.now();
        const isPlaying = created.isPlaying();
        if (now - lastUiTick.current > 180 || isPlaying !== playingRef.current) {
          lastUiTick.current = now;
          playingRef.current = isPlaying;
          setPlayhead(timeMs);
          setPlaying(isPlaying);
          setDuration(created.duration());
        }
      });
      const current = useAppStore.getState().world;
      if (current) {
        created.render(current);
        scheduler.current?.setWorld(current);
        setDuration(created.duration());
      }
      log("stage", `escenario ${kind} montado`);
    };
    mountStageRef.current = mountStage;
    const initial = useAppStore.getState().world?.renderer ?? "svg";
    void mountStage(initial).catch((cause) => logError("stage", "no se pudo crear el escenario", cause));
    return () => {
      cancelled = true;
      tickUnsub.current?.();
      stage.current?.destroy();
      stage.current = null;
      teardownRun();
      log("stage", "escenario destruido");
    };
  }, []);

  useEffect(() => {
    if (world) {
      if (stageKind.current !== world.renderer) {
        void mountStageRef.current(world.renderer).catch((cause) =>
          logError("stage", "no se pudo cambiar el renderer", cause),
        );
      }
      stage.current?.render(world);
      scheduler.current?.setWorld(world);
      setDuration(stage.current?.duration() ?? 0);
      log("stage", `world actualizado · r${world.revision} · ${Object.keys(world.entities).length} entidades`);
      if (!hadWorld.current && stageHost.current) {
        stageHost.current.classList.add("scene-enter");
        log("anim", "scene-in disparada");
      }
      hadWorld.current = true;
    } else {
      hadWorld.current = false;
      stage.current?.clear();
      stageHost.current?.classList.remove("scene-enter");
      log("stage", "escenario limpiado");
    }
  }, [world]);

  const fetchWorld = async (id: string) => {
    const seq = ++worldFetchSeq.current;
    const loaded = await getWorld(id);
    if (seq !== worldFetchSeq.current) return;
    const current = useAppStore.getState().world;
    if (loaded && current && loaded.revision < current.revision) {
      log("stage", `delta descartado por revisión anterior (${loaded.revision} < ${current.revision})`);
      return;
    }
    if (loaded) useAppStore.getState().setWorld(loaded);
  };

  const ensureConversation = async (): Promise<string> => {
    const state = useAppStore.getState();
    if (state.conversationId) {
      log("conversación", `reutilizando ${state.conversationId}`);
      return state.conversationId;
    }
    const conversation = await conversationsApi.create();
    log("conversación", `creada ${conversation.id}`);
    // Read current state again: boot may have finished during the request.
    const current = useAppStore.getState().conversations;
    useAppStore.getState().setConversations(
      current.some((item) => item.id === conversation.id) ? current : [conversation, ...current],
    );
    useAppStore.getState().setConversation(conversation.id);
    return conversation.id;
  };

  const openConversation = async (id: string) => {
    teardownRun();
    const seq = ++openSeq.current;
    log("conversación", `abriendo ${id}`);
    useAppStore.getState().setConversation(id);
    try {
      const loaded = await getWorld(id);
      if (seq !== openSeq.current || useAppStore.getState().conversationId !== id) return;
      log("conversación", `mundo cargado · ${loaded ? `r${loaded.revision}` : "vacío"}`);
      if (loaded) useAppStore.getState().setWorld(loaded);
    } catch (cause) {
      logError("conversación", "no se pudo cargar el mundo", cause);
      useAppStore.getState().setError("No se pudo cargar la lección.");
    }
    if (window.innerWidth <= 900) setSidebarOpen(false);
  };

  const launch = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || busy || running) return;
    log("composer", `enviando mensaje (${trimmed.length} caracteres)`);
    logDev("composer", "contenido del mensaje", trimmed);
    setBusy(true);
    stage.current?.pause();
    setPlaying(false);
    useAppStore.getState().setError(null);
    try {
      const id = await ensureConversation();
      const result = await conversationsApi.send(id, trimmed);
      log("run", `aceptado · ${result.runId}`);
      useAppStore.getState().setRun(result.runId);
      setWordData(null);
      setDraft("");
      const items = await conversationsApi.list(lessonQuery, showArchived);
      useAppStore.getState().setConversations(items.map((item) => item.id === id ? { ...item, lastGoal: trimmed, title: item.title || trimmed.slice(0, 60) } : item));

      teardownRun();
      activeRunId.current = result.runId;
      const audio = new AudioScheduler(
        (text) => useAppStore.getState().setCaption(text ?? ""),
        () => useAppStore.getState().rate,
        (timings, text, startMs) => setWordData({ timings, text, startMs }),
      );
      scheduler.current = audio;
      const initialWorld = useAppStore.getState().world;
      if (initialWorld) audio.setWorld(initialWorld);
      audio.connect(result.streamToken);

      streamClose.current = subscribeToEvents(
        id,
        (event, eventId) => {
          const eventRunId = "runId" in event ? event.runId : undefined;
          if (eventRunId && eventRunId !== activeRunId.current) {
            log("sse", `evento de run anterior ${eventRunId} ignorado`);
            return;
          }
          if (eventId) eventCursor.current = eventId;
          const current = useAppStore.getState();
          current.pushEvent(event);
          if (event.type === "narration") {
            audio.remember(event.segment);
          }
          if (event.type === "world_delta") {
            void fetchWorld(id).catch((cause) => logError("run", "falló la carga del world", cause));
          }
          if (event.type === "snapshot.request") {
            const { worldId, revision, runId } = event;
            void (async () => {
              if (snapshotBusy.current) return;
              snapshotBusy.current = true;
              try {
                let snapshotWorld = useAppStore.getState().world;
                if (!snapshotWorld || snapshotWorld.revision < revision) {
                  await fetchWorld(id).catch(() => undefined);
                  snapshotWorld = useAppStore.getState().world;
                }
                const target = stage.current;
                if (!target || !snapshotWorld) return;
                const dataUrl = await target.capture();
                if (!dataUrl) return;
                await uploadSnapshot(worldId, {
                  dataUrl,
                  width: snapshotWorld.viewport.width,
                  height: snapshotWorld.viewport.height,
                  capturedAt: new Date().toISOString(),
                  revision: Math.max(snapshotWorld.revision, revision),
                  runId,
                });
                log("snapshot", `captura enviada al agente · r${snapshotWorld.revision}`);
              } catch (cause) {
                logError("snapshot", "no se pudo enviar la captura", cause);
              } finally {
                snapshotBusy.current = false;
              }
            })();
          }
          if (event.type === "step" && event.call.name === "timeline.control" && event.result.ok) {
            const action = String(event.call.args.action ?? "");
            const value = event.call.args.value;
            const target = stage.current;
            if (target) {
              if (action === "play") {
                target.play();
                setPlaying(true);
              } else if (action === "pause") {
                target.pause();
                setPlaying(false);
              } else if (action === "seek" && typeof value === "number") {
                target.seek(value);
                setPlayhead(value);
              } else if (action === "rate" && typeof value === "number" && value > 0) {
                target.setRate(value);
                scheduler.current?.setRate(value);
                useAppStore.getState().setRate(value);
              }
              log("timeline", `control ${action} aplicado`);
            }
          }
          if (event.type === "agent_thought") logDev("agente", "pensamiento", event.text);
          if (event.type === "error") {
            logError("run", `error del agente · ${event.code}`, event.message);
            current.setError(event.message);
          }
          if (event.type === "done") {
            log("run", `terminado · r${event.revision}`);
            useAppStore.getState().setStatus("done");
            void fetchWorld(id)
              .catch((cause) => logError("run", "falló la carga final del world", cause))
              .finally(() => {
                closeStream();
                activeRunId.current = null;
                const state = useAppStore.getState();
                const target = stage.current;
                if (state.world && target) {
                  scheduler.current?.setWorld(state.world);
                  target.seek(0);
                  setPlayhead(0);
                  setDuration(target.duration());
                  target.play();
                  setPlaying(target.isPlaying());
                  log("run", "reproducción automática de la lección");
                }
              });
          }
        },
        (cause) => {
          logError("run", "stream caído", cause);
          useAppStore.getState().setError("Se perdió la conexión con la lección. Inténtalo de nuevo.");
        },
        eventCursor.current,
        () => useAppStore.getState().setError(null),
      );
    } catch (cause) {
      const message = errorMessage(cause);
      logError("composer", `falló el envío · ${message}`, cause);
      useAppStore.getState().setError(message);
    } finally {
      setBusy(false);
      log("composer", "envío finalizado");
    }
  };

  const logout = async () => {
    log("auth", "cerrando sesión");
    try {
      await authApi.logout();
    } catch (cause) {
      logError("auth", "falló el logout", cause);
    } finally {
      teardownRun();
      useAppStore.getState().reset();
      eventCursor.current = undefined;
      try {
        await authApi.guest();
        useAppStore.getState().setGuest(true);
        log("auth", "sesión de invitado restaurada");
      } catch (cause) {
        logError("auth", "no se pudo restaurar la sesión de invitado", cause);
      }
    }
  };

  const openAuth = (mode: "login" | "register" | "reset") => {
    triggerRef.current = document.activeElement as HTMLElement;
    useAppStore.getState().openAuth(mode);
  };

  return (
    <div className={sidebarOpen ? "app-shell" : "app-shell sidebar-closed"}>
      {sidebarOpen && (
        <div className="drawer-scrim" aria-hidden="true" onClick={() => { log("ui", "cerrando sidebar (scrim)"); setSidebarOpen(false); }} />
      )}

      <aside className="sidebar" aria-label="Lecciones" inert={!sidebarOpen}>
        <div className="sidebar-head">
          <span className="brand" translate="no">junxef</span>
          <button className="icon-button" onClick={() => { log("ui", "cerrando sidebar"); setSidebarOpen(false); }} aria-label="Cerrar menú">
            <CloseIcon size={18} />
          </button>
        </div>

        <button
          className="new-lesson"
          onClick={() => {
            log("ui", "nueva lección");
            teardownRun();
            eventCursor.current = undefined;
            useAppStore.getState().resetSession();
            void ensureConversation().catch((cause) => {
              logError("ui", "no se pudo crear la conversación", cause);
              useAppStore.getState().setError(errorMessage(cause));
            });
          }}
        >
          <AddIcon size={18} />
          <span>Nueva lección</span>
        </button>

        <div className="lesson-tools">
          <input
            className="lesson-search"
            type="search"
            placeholder="Buscar lecciones…"
            aria-label="Buscar lecciones"
            value={lessonQuery}
            onChange={(event) => {
              setLessonQuery(event.target.value);
              void refreshLessons();
            }}
          />
          <button
            type="button"
            className="ghost-button compact"
            aria-pressed={showArchived}
            onClick={() => {
              setShowArchived((value) => !value);
              void conversationsApi.list(lessonQuery, !showArchived)
                .then((items) => useAppStore.getState().setConversations(items))
                .catch((cause) => logError("ui", "no se pudo filtrar el historial", cause));
            }}
          >
            {showArchived ? "Ocultar archivadas" : "Ver archivadas"}
          </button>
        </div>

        <nav className="lesson-list" aria-label="Historial">
          {conversations.length === 0 ? (
            <p className="sidebar-empty">Tus lecciones aparecerán aquí.</p>
          ) : (
            conversations.map((conversation) => (
              <div key={conversation.id} className="lesson-row">
                <button
                  className={conversation.id === conversationId ? "lesson-item is-active" : "lesson-item"}
                  onClick={() => void openConversation(conversation.id)}
                >
                  <LessonIcon size={16} className="lesson-icon" />
                  <span>{conversation.title ?? conversation.lastGoal ?? "Lección nueva"}</span>
                </button>
                <button type="button" className="row-action" aria-label="Renombrar lección" title="Renombrar" onClick={() => void renameLesson(conversation.id)}>✎</button>
                <button
                  type="button"
                  className="row-action"
                  aria-label={conversation.archived ? "Restaurar lección" : "Archivar lección"}
                  title={conversation.archived ? "Restaurar" : "Archivar"}
                  onClick={() => void archiveLesson(conversation.id, !conversation.archived)}
                >
                  {conversation.archived ? "↥" : "⊠"}
                </button>
                <button type="button" className="row-action" aria-label="Eliminar lección" title="Eliminar" onClick={() => void deleteLesson(conversation.id)}>×</button>
              </div>
            ))
          )}
        </nav>

        <div className="sidebar-foot">
          {user ? (
            <>
              <div className="account-row">
                <span className="account-avatar"><PersonIcon size={16} /></span>
                <span className="account-name">{user.name ?? user.email}</span>
              </div>
              <button className="ghost-button" onClick={() => void logout()}>Salir</button>
            </>
          ) : (
            <button className="ghost-button" onClick={() => openAuth("login")}>
              {guest ? "Entrar" : "Iniciar sesión"}
            </button>
          )}
        </div>
      </aside>

      <main className="workspace" id="main">
        <button
          className="floating-icon menu-fab sidebar-open"
          onClick={() => { log("ui", "abriendo sidebar"); setSidebarOpen(true); }}
          aria-label="Abrir menú"
        >
          <MenuIcon size={19} />
        </button>
        <button
          className="floating-icon theme-fab"
          onClick={() => {
            const next = theme === "dark" ? "light" : "dark";
            log("ui", `cambiando tema a ${next}`);
            useAppStore.getState().setTheme(next);
          }}
          aria-label={theme === "dark" ? "Cambiar a tema claro" : "Cambiar a tema oscuro"}
          title={theme === "dark" ? "Tema claro" : "Tema oscuro"}
        >
          {theme === "dark" ? <LightModeIcon size={19} /> : <DarkModeIcon size={19} />}
        </button>
        <button
          className="floating-icon tts-fab"
          onClick={() => {
            const next = !piperEnabled;
            setPiperWebEnabled(next);
            setPiperEnabled(next);
            log("voz", next ? "Piper local activado" : "Piper local desactivado");
          }}
          aria-label={piperEnabled ? "Desactivar voz local Piper" : "Activar voz local Piper"}
          title={piperEnabled ? "Voz local Piper activada" : "Usar voz local Piper (WASM)"}
        >
          {piperEnabled ? "🎧" : "🔈"}
        </button>

        <header className="workspace-header">
          <div>
            <span className="workspace-eyebrow">Lección visual</span>
            <h1>{lessonTitle}</h1>
          </div>
          <span className={running ? "status-pill is-running" : "status-pill"}>
            {running ? "Creando escena…" : status === "done" ? "Lección lista" : "Listo para empezar"}
          </span>
        </header>

        <div className="canvas">
          <div className="canvas-stage" ref={stageHost} role="img" aria-label="Escena animada de la lección" />
        </div>

        {world && duration > 0 && (
          <div className="lesson-player" role="group" aria-label="Reproducción de la lección">
            <button
              type="button"
              className="player-button"
              onClick={togglePlay}
              aria-label={playing ? "Pausar lección" : "Reproducir lección"}
              title={playing ? "Pausar" : "Reproducir"}
            >
              {playing ? <PauseIcon size={18} /> : <PlayIcon size={18} />}
            </button>
            <input
              type="range"
              className="player-range"
              min={0}
              max={Math.max(1, Math.round(duration))}
              step={100}
              value={Math.min(Math.round(playhead), Math.max(1, Math.round(duration)))}
              onChange={(event) => {
                const next = Number(event.target.value);
                stage.current?.seek(next);
                setPlayhead(next);
                log("ui", `seek ${next} ms`);
              }}
              aria-label="Posición de la lección"
              aria-valuetext={`${formatTime(playhead)} de ${formatTime(duration)}`}
            />
            <button
              type="button"
              className="player-button"
              onClick={repeatFromHere}
              aria-label="Repetir la explicación desde aquí"
              title="Repetir desde aquí"
            >
              ↺
            </button>
            <span className="player-time">
              {formatTime(playhead)} / {formatTime(duration)}
            </span>
          </div>
        )}

        {selectedEntity && (
          <div className="selection-bar" role="status">
            <span>Seleccionado: <strong>{selectedEntity.label}</strong></span>
            <button type="button" onClick={() => handleExplain(selectedEntity.id)}>Explicar</button>
            <button type="button" aria-label="Deseleccionar" onClick={() => stage.current?.clearSelection?.()}>×</button>
          </div>
        )}
        {caption && (
          <p className="space-caption" aria-live="polite">
            {wordData && wordData.text === caption ? (
              wordData.timings.map((timing, index) => (
                <span key={`${timing.word}-${index}`} className={index === activeWord ? "word-active" : undefined}>
                  {timing.word}{" "}
                </span>
              ))
            ) : (
              caption
            )}
          </p>
        )}
        {transcript.length > 0 && (
          <ol className="lesson-transcript" aria-label="Transcripción de la lección">
            {transcript.map((entry) => (
              <li key={entry.id}>
                <span className="transcript-time">{formatTime(entry.t)}</span>
                <span>{entry.text}</span>
              </li>
            ))}
          </ol>
        )}
        {error && (
          <div className="space-error" role="alert" aria-live="polite">
            <span>{error}</span>
            <button type="button" onClick={() => window.location.reload()}>Reintentar</button>
          </div>
        )}

        <form
          className="composer"
          onSubmit={(event) => {
            event.preventDefault();
            void launch(draft);
          }}
        >
          <button
            type="button"
            className="rate-button"
            onClick={() => {
              const index = SPEEDS.indexOf(rate);
              const next = index < 0 ? SPEEDS[0]! : SPEEDS[(index + 1) % SPEEDS.length]!;
              useAppStore.getState().setRate(next);
              stage.current?.setRate(next);
              scheduler.current?.setRate(next);
              log("ui", `velocidad ${next}×`);
            }}
            aria-label={`Velocidad ${rate}×, cambiar`}
            title="Velocidad de narración"
          >
            <SpeedIcon size={15} />
            <span>{rate}×</span>
          </button>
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
          <button type="submit" className="send-button" disabled={busy || running || !draft.trim()}>
            {busy || running ? <><span className="progress-indicator" aria-hidden="true" /> Enviando</> : <><SendIcon size={17} /> Enviar</>}
          </button>
        </form>
      </main>

      {authModal && <AuthModal mode={authModal} onClose={() => triggerRef.current?.focus()} />}
    </div>
  );
}
