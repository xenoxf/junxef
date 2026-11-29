import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import {
  authApi,
  CONNECTION_ERROR_MESSAGE,
  conversationsApi,
  getWorld,
  subscribeToEvents,
  uploadSnapshot,
} from "./api/client";
import { notifyError, notifyInfo, notifySuccess } from "./lib/notify";
import type { Conversation, User } from "./api/client";
import { createStage } from "./scene/create-stage";
import { isPiperWebEnabled, setPiperWebEnabled } from "./narration/piper-web";
import type { Stage } from "./scene/stage";
import type { WordTiming } from "@junxef/shared";
import { AudioScheduler } from "./narration/audio-scheduler";
import { AuthModal } from "./components/auth/auth-modal";
import { Sidebar } from "./components/sidebar";
import type { LessonActions } from "./components/sidebar";
import {
  Composer,
  EmptyState,
  ExplanationPanel,
  LessonCaption,
  LessonPlayer,
  SelectionBar,
  WorkspaceHeader,
  WorkspaceTools,
  toTranscript,
} from "./workspace";
import { log, logDev, logError } from "./debug/log";
import { Toaster } from "./components/ui/toaster";
import { UserDeltaQueue } from "./api/user-delta-queue";
import { hasActiveRun, useAppStore } from "./store/useAppStore";
import "./styles.css";

interface BootResult {
  user: User | null;
  guestCreated: boolean;
  items: Conversation[];
  error: string | null;
  historyError: string | null;
}

const errorMessage = (cause: unknown): string => cause instanceof Error ? cause.message : String(cause);

// StrictMode mounts the app twice in development. Memoise the one-time boot so
// we don't create two guest sessions and two history requests on every reload.
let bootPromise: Promise<BootResult> | null = null;

function loadInitialData(): Promise<BootResult> {
  if (bootPromise) return bootPromise;
  bootPromise = (async () => {
    let user: User | null = null;
    let guestCreated = false;
    let error: string | null = null;
    let historyError: string | null = null;
    try {
      user = (await authApi.me()).user;
      log("auth", `sesión de usuario · ${user.email}`);
    } catch {
      log("auth", "sin sesión de usuario, probando invitado");
      try {
        await authApi.guest();
        log("auth", "sesión de invitado creada");
        guestCreated = true;
      } catch (cause) {
        logError("auth", "no se pudo crear sesión de invitado", cause);
        error = errorMessage(cause);
      }
    }
    let items: Conversation[] = [];
    try {
      items = await conversationsApi.list();
      log("app", `historial cargado · ${items.length} lecciones`);
    } catch (cause) {
      logError("app", "no se pudo cargar el historial", cause);
      historyError = errorMessage(cause);
    }
    return { user, guestCreated, items, error, historyError };
  })();
  return bootPromise;
}

const SPEEDS = [1, 1.25, 1.5];
const formatTime = (ms: number): string => {
  const total = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
};

interface WordData {
  timings: WordTiming[];
  text: string;
  startMs: number;
}

export function App() {
  const user = useAppStore((state) => state.user);
  const guest = useAppStore((state) => state.guest);
  const conversations = useAppStore((state) => state.conversations);
  const conversationId = useAppStore((state) => state.conversationId);
  const world = useAppStore((state) => state.world);
  const caption = useAppStore((state) => state.caption);
  const status = useAppStore((state) => state.status);
  const authModal = useAppStore((state) => state.authModal);
  const rate = useAppStore((state) => state.rate);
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
  const activeRunId = useRef<string | null>(null);
  // `busy` in React state is stale inside the toast's retry callback, so the
  // in-flight guard needs a ref that is shared by launch() and retryRun().
  const busyRef = useRef(false);
  const worldFetchSeq = useRef(0);
  const openSeq = useRef(0);
  const hadWorld = useRef(false);
  const triggerRef = useRef<HTMLElement | null>(null);
  const snapshotBusy = useRef(false);
  const lastUiTick = useRef(0);
  const playingRef = useRef(false);
  // Coalesces rapid interaction deltas and flushes them serially, always
  // reading the revision returned by the previous response.
  const userDeltas = useRef<UserDeltaQueue | null>(null);
  if (!userDeltas.current) userDeltas.current = new UserDeltaQueue();
  const [piperEnabled, setPiperEnabled] = useState(() => isPiperWebEnabled());
  const [lessonQuery, setLessonQuery] = useState("");
  const [selectedEntity, setSelectedEntity] = useState<{ id: string; label: string } | null>(null);
  const [wordData, setWordData] = useState<WordData | null>(null);
  // While a lesson is loading, keep the composer where it was and suppress the
  // "new lesson" prompt: otherwise switching chats flashes the empty layout.
  const [switchingLesson, setSwitchingLesson] = useState(false);
  const [explanationOpen, setExplanationOpen] = useState(true);

  const running = status === "running" || status === "starting";
  const transcript = useMemo(() => toTranscript(events), [events]);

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

  const createScheduler = () => new AudioScheduler(
    (text) => useAppStore.getState().setCaption(text ?? ""),
    () => useAppStore.getState().rate,
    (timings, text, startMs) => setWordData({ timings, text, startMs }),
    (cause) => notifyInfo("Narración no disponible", errorMessage(cause)),
  );

  const runIsActive = () => {
    const state = useAppStore.getState();
    return busyRef.current || activeRunId.current !== null || hasActiveRun(state.status, state.runId);
  };

  const handleStageKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!world) return;
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      togglePlay();
    } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      const step = event.key === "ArrowRight" ? 5000 : -5000;
      seek(Math.min(duration, Math.max(0, (stage.current?.time() ?? playhead) + step)));
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      seek(event.key === "Home" ? 0 : duration);
    }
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

  const seek = (next: number) => {
    stage.current?.seek(next);
    setPlayhead(next);
    log("ui", `seek ${next} ms`);
  };

  const refreshLessons = async (query = lessonQuery): Promise<void> => {
    const items = await conversationsApi.list(query, false);
    useAppStore.getState().setConversations(items);
  };

  const renameLesson = async (id: string): Promise<void> => {
    const current = useAppStore.getState().conversations.find((item) => item.id === id);
    const title = window.prompt("Título de la lección", current?.title ?? current?.lastGoal ?? "");
    if (!title?.trim()) return;
    try {
      await conversationsApi.rename(id, title.trim());
      await refreshLessons();
      notifySuccess("Lección renombrada");
    } catch (cause) {
      logError("ui", "no se pudo renombrar la lección", cause);
      notifyError("No se pudo renombrar la lección", { description: errorMessage(cause) });
    }
  };

  const archiveLesson = async (id: string, archived: boolean): Promise<void> => {
    try {
      await conversationsApi.setArchived(id, archived);
      await refreshLessons();
      notifySuccess(archived ? "Lección archivada" : "Lección restaurada");
    } catch (cause) {
      logError("ui", "no se pudo cambiar el estado de la lección", cause);
      notifyError("No se pudo cambiar el estado de la lección", { description: errorMessage(cause) });
    }
  };

  const deleteLesson = async (id: string): Promise<void> => {
    if (!window.confirm("¿Eliminar esta lección y su historial?")) return;
    try {
      await conversationsApi.remove(id);
      await refreshLessons();
      notifySuccess("Lección eliminada");
    } catch (cause) {
      logError("ui", "no se pudo eliminar la lección", cause);
      notifyError("No se pudo eliminar la lección", { description: errorMessage(cause) });
    }
  };

  useEffect(() => {
    let active = true;
    log("app", "arrancando");
    void loadInitialData().then(({ user: current, guestCreated, items, error: bootError, historyError }) => {
      if (!active) return;
      if (current) useAppStore.getState().setUser(current);
      else if (guestCreated) useAppStore.getState().setGuest(true);
      if (bootError) {
        useAppStore.getState().setError(bootError);
        const isConnectionError = bootError === CONNECTION_ERROR_MESSAGE;
        notifyError(
          isConnectionError ? "No se pudo conectar con el servidor" : "No se pudo iniciar la sesión",
          {
            description: isConnectionError ? "Comprueba que el backend esté en marcha." : bootError,
            onRetry: () => window.location.reload(),
          },
        );
      } else if (historyError) {
        notifyError("No se pudo cargar el historial de lecciones", {
          description: historyError,
          onRetry: () => window.location.reload(),
        });
      }
      useAppStore.getState().setConversations(items);
    });
    return () => {
      active = false;
      userDeltas.current?.clear();
      teardownRun();
      log("app", "desmontando");
    };
  }, []);

  const applyUserDelta = (ops: Array<Record<string, unknown>>): void => {
    userDeltas.current?.enqueue(ops, (cause) => {
      logError("stage", "no se pudo aplicar el cambio del usuario", cause);
      notifyError("No se pudo guardar el cambio en la escena", { description: errorMessage(cause) });
    });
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
      // Preserve the transport across a renderer swap: without this the new
      // stage starts at 0 while the UI still reports "playing" (P0 in audit).
      const savedTime = stage.current?.time() ?? 0;
      const savedPlaying = stage.current?.isPlaying() ?? false;
      const savedRate = useAppStore.getState().rate;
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
      // Restore clock and voice together so narration never drifts from the
      // scene when svg <-> pixi is swapped mid-lesson.
      created.setRate(savedRate);
      created.seek(savedTime);
      if (savedPlaying) created.play();
      else created.pause();
      scheduler.current?.restorePlayback(savedTime, savedRate, savedPlaying);
      playingRef.current = savedPlaying;
      setPlaying(savedPlaying);
      setPlayhead(savedTime);
      log("stage", `escenario ${kind} montado${created.degraded ? " (fallback SVG)" : ""}`);
    };
    mountStageRef.current = mountStage;
    const initial = useAppStore.getState().world?.renderer ?? "svg";
    void mountStage(initial).catch((cause) => {
      logError("stage", "no se pudo crear el escenario", cause);
      notifyError("No se pudo preparar el escenario", {
        description: errorMessage(cause),
        onRetry: () => window.location.reload(),
      });
    });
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
        void mountStageRef.current(world.renderer).catch((cause) => {
          logError("stage", "no se pudo cambiar el renderer", cause);
          notifyError("No se pudo cambiar el escenario", { description: errorMessage(cause) });
        });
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
    const state = useAppStore.getState();
    // The world belongs to a conversation: a response for a lesson that was
    // closed while the request was in flight must never be applied.
    if (state.conversationId !== id) {
      log("stage", `world de ${id} descartado: conversación ya cerrada`);
      return;
    }
    const current = state.world;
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
    // Pending interaction deltas belong to the lesson we are leaving.
    userDeltas.current?.clear();
    // Invalidate worlds requested by the lesson we are leaving.
    worldFetchSeq.current += 1;
    log("conversación", `abriendo ${id}`);
    setSwitchingLesson(true);
    // setConversation clears the SSE cursor and all run state: event ids are
    // global, so a stale cursor would swallow every event of this lesson.
    useAppStore.getState().setConversation(id);
    setPlayhead(0);
    setDuration(0);
    setPlaying(false);
    playingRef.current = false;
    setWordData(null);
    setSelectedEntity(null);
    stage.current?.pause();
    stage.current?.clear();
    try {
      const loaded = await getWorld(id);
      if (seq !== openSeq.current || useAppStore.getState().conversationId !== id) return;
      log("conversación", `mundo cargado · ${loaded ? `r${loaded.revision}` : "vacío"}`);
      if (loaded) useAppStore.getState().setWorld(loaded);
    } catch (cause) {
      const message = errorMessage(cause);
      logError("conversación", "no se pudo cargar el mundo", cause);
      useAppStore.getState().setError(message);
      notifyError("No se pudo cargar la lección", {
        description: message,
        onRetry: () => void openConversation(id),
      });
    } finally {
      if (seq === openSeq.current) setSwitchingLesson(false);
    }
    if (window.innerWidth <= 900) setSidebarOpen(false);
  };

  const launch = async (text: string) => {
    const trimmed = text.trim();
    // `busy`/`running` from the render closure are stale inside the toast's
    // retry action, so check the authoritative state and refs instead.
    if (!trimmed || runIsActive()) return;
    log("composer", `enviando mensaje (${trimmed.length} caracteres)`);
    logDev("composer", "contenido del mensaje", trimmed);
    busyRef.current = true;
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
      const items = await conversationsApi.list(lessonQuery, false);
      useAppStore.getState().setConversations(items.map((item) => item.id === id ? { ...item, lastGoal: trimmed, title: item.title || trimmed.slice(0, 60) } : item));

      teardownRun();
      activeRunId.current = result.runId;
      const audio = createScheduler();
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
          const current = useAppStore.getState();
          if (eventId) current.setEventCursor(eventId);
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
            // Terminal event: release the stream and the narration socket.
            teardownRun();
            notifyError("No se pudo generar la lección", {
              description: event.message,
              onRetry: event.retryable ? retryRun : undefined,
              retryLabel: "Reintentar generación",
            });
          }
          if (event.type === "done") {
            log("run", `terminado · r${event.revision}`);
            useAppStore.getState().setStatus("done");
            notifySuccess("Lección lista", "Ya puedes reproducir la explicación.");
            void fetchWorld(id)
              .catch((cause) => logError("run", "falló la carga final del world", cause))
              .finally(() => {
                // A newer lesson or run may have been opened while the final
                // world was loading: never tear down *that* run's resources.
                if (activeRunId.current !== result.runId || useAppStore.getState().conversationId !== id) return;
                // The run is over: close the stream and the narration socket
                // and drop its buffer. Playback continues with local speech.
                teardownRun();
                const state = useAppStore.getState();
                const target = stage.current;
                if (state.world && target) {
                  const playback = createScheduler();
                  scheduler.current = playback;
                  playback.setWorld(state.world);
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
          const message = "Se perdió la conexión con la lección. Inténtalo de nuevo.";
          useAppStore.getState().setError(message);
          teardownRun();
          notifyError("Conexión perdida", { description: message, onRetry: retryRun });
        },
        useAppStore.getState().eventCursor,
        () => log("sse", "stream listo"),
      );
    } catch (cause) {
      const message = errorMessage(cause);
      logError("composer", `falló el envío · ${message}`, cause);
      useAppStore.getState().setError(message);
      teardownRun();
      notifyError("No se pudo enviar el mensaje", { description: message, onRetry: retryRun });
    } finally {
      busyRef.current = false;
      setBusy(false);
      log("composer", "envío finalizado");
    }
  };

  const retryRun = () => {
    // A toast action keeps the closure from the failed run, where `busy` and
    // `running` were both false. Re-check live state before resending.
    if (runIsActive()) {
      log("ui", "reintento ignorado: ya hay un run activo");
      return;
    }
    const goal = useAppStore.getState().conversations.find((item) => item.id === conversationId)?.lastGoal ?? draft;
    if (!goal) {
      window.location.reload();
      return;
    }
    log("ui", "reintentando la lección");
    void launch(goal);
  };

  const startNewLesson = () => {
    log("ui", "nueva lección");
    teardownRun();
    useAppStore.getState().setEventCursor(undefined);
    useAppStore.getState().resetSession();
    void ensureConversation().catch((cause) => {
      const message = errorMessage(cause);
      logError("ui", "no se pudo crear la conversación", cause);
      useAppStore.getState().setError(message);
      notifyError("No se pudo crear la lección", { description: message, onRetry: startNewLesson });
    });
  };

  const changeQuery = (query: string) => {
    setLessonQuery(query);
    void refreshLessons(query).catch((cause) => {
      logError("ui", "no se pudo buscar lecciones", cause);
      notifyError("No se pudo buscar lecciones", { description: errorMessage(cause) });
    });
  };

  const logout = async () => {
    log("auth", "cerrando sesión");
    try {
      await authApi.logout();
    } catch (cause) {
      logError("auth", "falló el logout", cause);
      notifyError("No se pudo cerrar la sesión", { description: errorMessage(cause) });
    } finally {
      teardownRun();
      useAppStore.getState().reset();
      useAppStore.getState().setEventCursor(undefined);
      try {
        await authApi.guest();
        useAppStore.getState().setGuest(true);
        log("auth", "sesión de invitado restaurada");
      } catch (cause) {
        logError("auth", "no se pudo restaurar la sesión de invitado", cause);
        notifyError("No se pudo iniciar la sesión de invitado", {
          description: errorMessage(cause),
          onRetry: () => void logout(),
        });
      }
    }
  };

  const openAuth = (mode: "login" | "register" | "reset") => {
    triggerRef.current = document.activeElement as HTMLElement;
    useAppStore.getState().openAuth(mode);
  };

  const cycleRate = () => {
    const index = SPEEDS.indexOf(rate);
    const next = index < 0 ? SPEEDS[0]! : SPEEDS[(index + 1) % SPEEDS.length]!;
    useAppStore.getState().setRate(next);
    stage.current?.setRate(next);
    scheduler.current?.setRate(next);
    log("ui", `velocidad ${next}×`);
  };

  const togglePiper = () => {
    const next = !piperEnabled;
    setPiperWebEnabled(next);
    setPiperEnabled(next);
    log("voz", next ? "Piper local activado" : "Piper local desactivado");
  };

  const lessonActions: LessonActions = {
    onOpen: (id) => void openConversation(id),
    onRename: (id) => void renameLesson(id),
    onArchive: (id, archived) => void archiveLesson(id, archived),
    onDelete: (id) => void deleteLesson(id),
  };

  return (
    <div className={sidebarOpen ? "app-shell" : "app-shell sidebar-closed"}>
      {sidebarOpen && (
        <div
          className="drawer-scrim"
          aria-hidden="true"
          onClick={() => { log("ui", "cerrando sidebar (scrim)"); setSidebarOpen(false); }}
        />
      )}

      <Sidebar
        open={sidebarOpen}
        conversations={conversations}
        activeId={conversationId}
        query={lessonQuery}
        user={user}
        guest={guest}
        actions={lessonActions}
        onClose={() => { log("ui", "cerrando sidebar"); setSidebarOpen(false); }}
        onNewLesson={startNewLesson}
        onQueryChange={changeQuery}
        onLogin={() => openAuth("login")}
        onLogout={() => void logout()}
      />

      <main className="workspace" id="main">
        <WorkspaceTools
          piperEnabled={piperEnabled}
          explanationOpen={explanationOpen}
          onOpenSidebar={() => { log("ui", "abriendo sidebar"); setSidebarOpen(true); }}
          onTogglePiper={togglePiper}
          onToggleExplanation={() => setExplanationOpen((open) => !open)}
        />
        <WorkspaceHeader status={status} running={running} />

        <div className="canvas">
          <div
            className="canvas-stage"
            ref={stageHost}
            role={world ? "button" : undefined}
            tabIndex={world ? 0 : -1}
            aria-hidden={world ? undefined : true}
            aria-label="Escena animada de la lección. Espacio para reproducir o pausar, flechas para avanzar o retroceder"
            aria-keyshortcuts="Space Enter ArrowLeft ArrowRight Home End"
            onKeyDown={handleStageKeyDown}
          />
        </div>

        {!world && !switchingLesson && <EmptyState />}
        {!world && switchingLesson && (
          <p className="lesson-loading" role="status">Cargando lección…</p>
        )}

        {world && duration > 0 && (
          <LessonPlayer
            playing={playing}
            playhead={playhead}
            duration={duration}
            onToggle={togglePlay}
            onRepeat={repeatFromHere}
            onSeek={seek}
            timeLabel={formatTime}
          />
        )}

        <LessonCaption caption={caption} world={world} wordData={wordData} playhead={playhead} />
        {world && !switchingLesson && explanationOpen && (
          <ExplanationPanel
            segments={world.narration}
            liveEntries={transcript}
            playhead={playhead}
            playing={playing}
            generating={running}
            onSeek={seek}
            onClose={() => setExplanationOpen(false)}
            timeLabel={formatTime}
          />
        )}

        {selectedEntity && (
          <SelectionBar
            label={selectedEntity.label}
            onExplain={() => handleExplain(selectedEntity.id)}
            onClear={() => stage.current?.clearSelection?.()}
          />
        )}

        <Composer
          draft={draft}
          rate={rate}
          busy={busy}
          running={running}
          hasWorld={Boolean(world) || switchingLesson}
          onDraftChange={setDraft}
          onSubmit={() => void launch(draft)}
          onCycleRate={cycleRate}
        />

      </main>

      {authModal && <AuthModal mode={authModal} onClose={() => triggerRef.current?.focus()} />}
      <Toaster />
    </div>
  );
}
