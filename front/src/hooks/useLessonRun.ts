import { useRef, useState } from "react";
import type { RealtimeEvent, World } from "@junxef/shared";
import type { StageController } from "./useStage";
import type { AppBridgeRef } from "./appBridge";
import { conversationService } from "../services/conversationService";
import { worldService } from "../services/worldService";
import { subscribeToEvents } from "../services/streamService";
import { AudioScheduler } from "../services/narration/audioScheduler";
import { UserDeltaQueue } from "../services/userDeltaService";
import { log, logDev, logError } from "../services/logService";
import { toErrorMessage } from "../services/handleErrorService";
import { hasActiveRun, useAppStore } from "../store/useAppStore";
import { notifyError, notifyInfo, notifySuccess } from "../lib/notify";
import type { WordData } from "../types/narration";

interface LessonRunOptions {
  stage: StageController;
  bridge: AppBridgeRef;
  getLessonQuery: () => string;
  getDraft: () => string;
  onClearDraft: () => void;
}

/** Owns run submission, SSE events, narration audio and interaction deltas. */
export function useLessonRun({ stage, bridge, getLessonQuery, getDraft, onClearDraft }: LessonRunOptions) {
  const [busy, setBusy] = useState(false);
  const [wordData, setWordData] = useState<WordData | null>(null);
  const scheduler = useRef<AudioScheduler | null>(null);
  const streamClose = useRef<(() => void) | null>(null);
  const activeRunId = useRef<string | null>(null);
  const busyRef = useRef(false);
  const snapshotBusy = useRef(false);
  const userDeltas = useRef<UserDeltaQueue | null>(null);
  if (!userDeltas.current) userDeltas.current = new UserDeltaQueue();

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
    (cause) => notifyInfo("Narración no disponible", toErrorMessage(cause)),
  );

  const runIsActive = () => {
    const state = useAppStore.getState();
    return busyRef.current || activeRunId.current !== null || hasActiveRun(state.status, state.runId);
  };

  const applySnapshot = async (
    event: Extract<RealtimeEvent, { type: "snapshot.request" }>,
    conversationId: string,
  ) => {
    if (snapshotBusy.current) return;
    snapshotBusy.current = true;
    try {
      let world = useAppStore.getState().world;
      if (!world || world.revision < event.revision) {
        await bridge.current.fetchWorld(conversationId);
        world = useAppStore.getState().world;
      }
      const target = stage.stage();
      if (!target || !world) return;
      const dataUrl = await target.capture();
      if (!dataUrl) return;
      await worldService.uploadSnapshot(event.worldId, {
        dataUrl,
        width: world.viewport.width,
        height: world.viewport.height,
        capturedAt: new Date().toISOString(),
        revision: Math.max(world.revision, event.revision),
        runId: event.runId,
      });
      log("snapshot", `captura enviada al agente · r${world.revision}`);
    } catch (cause) {
      logError("snapshot", "no se pudo enviar la captura", cause);
    } finally {
      snapshotBusy.current = false;
    }
  };

  const handleEvent = (
    event: RealtimeEvent,
    eventId: string,
    conversationId: string,
    audio: AudioScheduler,
    runId: string,
  ) => {
    const eventRunId = "runId" in event ? event.runId : undefined;
    if (eventRunId && eventRunId !== activeRunId.current) {
      log("sse", `evento de run anterior ${eventRunId} ignorado`);
      return;
    }
    const current = useAppStore.getState();
    if (eventId) current.setEventCursor(eventId);
    current.pushEvent(event);

    if (event.type === "narration") audio.remember(event.segment);
    if (event.type === "world_delta") {
      void bridge.current.fetchWorld(conversationId).catch((cause) => logError("run", "falló la carga del world", cause));
    }
    if (event.type === "snapshot.request") void applySnapshot(event, conversationId);
    if (event.type === "step" && event.call.name === "timeline.control" && event.result.ok) {
      const action = String(event.call.args.action ?? "");
      const value = event.call.args.value;
      if (action === "play") { stage.stage()?.play(); stage.setPlaying(true); }
      else if (action === "pause") { stage.stage()?.pause(); stage.setPlaying(false); }
      else if (action === "seek" && typeof value === "number") stage.seek(value);
      else if (action === "rate" && typeof value === "number" && value > 0) {
        stage.setRate(value);
        scheduler.current?.setRate(value);
        useAppStore.getState().setRate(value);
      }
      log("timeline", `control ${action} aplicado`);
    }
    if (event.type === "agent_thought") logDev("agente", "pensamiento", event.text);
    if (event.type === "error") {
      logError("run", `error del agente · ${event.code}`, event.message);
      current.setError(event.message);
      // Terminal event: release the stream and the narration socket.
      teardownRun();
      notifyError("No se pudo generar la lección", {
        description: event.message,
        onRetry: event.retryable ? () => bridge.current.retryRun() : undefined,
        retryLabel: "Reintentar generación",
      });
    }
    if (event.type === "done") {
      log("run", `terminado · r${event.revision}`);
      useAppStore.getState().setStatus("done");
      notifySuccess("Lección lista", "Ya puedes reproducir la explicación.");
      void bridge.current.fetchWorld(conversationId)
        .catch((cause) => logError("run", "falló la carga final del world", cause))
        .finally(() => {
          // A newer lesson or run may have been opened while the final world
          // was loading: never tear down *that* run's resources.
          if (activeRunId.current !== runId || useAppStore.getState().conversationId !== conversationId) return;
          teardownRun();
          const state = useAppStore.getState();
          const target = stage.stage();
          if (state.world && target) {
            const playback = createScheduler();
            scheduler.current = playback;
            playback.setWorld(state.world);
            target.seek(0);
            stage.setTransport(0, target.duration(), true);
            target.play();
            log("run", "reproducción automática de la lección");
          }
        });
    }
  };

  const launch = async (text: string) => {
    const trimmed = text.trim();
    // `busy`/`running` from the render closure are stale inside the toast's
    // retry callback, so check the authoritative state and refs instead.
    if (!trimmed || runIsActive()) return;
    log("composer", `enviando mensaje (${trimmed.length} caracteres)`);
    logDev("composer", "contenido del mensaje", trimmed);
    busyRef.current = true;
    setBusy(true);
    stage.pause();
    useAppStore.getState().setError(null);
    try {
      const id = await bridge.current.ensureConversation();
      const result = await conversationService.send(id, trimmed);
      log("run", `aceptado · ${result.runId}`);
      useAppStore.getState().setRun(result.runId);
      setWordData(null);
      onClearDraft();
      const items = await conversationService.list({ query: getLessonQuery(), includeArchived: false });
      useAppStore.getState().setConversations(
        items.map((item) => item.id === id
          ? { ...item, lastGoal: trimmed, title: item.title || trimmed.slice(0, 60) }
          : item),
      );

      teardownRun();
      activeRunId.current = result.runId;
      const audio = createScheduler();
      scheduler.current = audio;
      const initialWorld = useAppStore.getState().world;
      if (initialWorld) audio.setWorld(initialWorld);
      audio.connect(result.streamToken);

      streamClose.current = subscribeToEvents(id, {
        onEvent: (event, eventId) => handleEvent(event, eventId, id, audio, result.runId),
        onError: (cause) => {
          logError("run", "stream caído", cause);
          const message = "Se perdió la conexión con la lección. Inténtalo de nuevo.";
          useAppStore.getState().setError(message);
          teardownRun();
          notifyError("Conexión perdida", { description: message, onRetry: () => bridge.current.retryRun() });
        },
        after: useAppStore.getState().eventCursor,
        onOpen: () => log("sse", "stream listo"),
      });
    } catch (cause) {
      const message = toErrorMessage(cause);
      logError("composer", `falló el envío · ${message}`, cause);
      useAppStore.getState().setError(message);
      teardownRun();
      notifyError("No se pudo enviar el mensaje", {
        description: message,
        onRetry: () => bridge.current.retryRun(),
      });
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
    const state = useAppStore.getState();
    const goal = state.conversations.find((item) => item.id === state.conversationId)?.lastGoal ?? getDraft();
    if (!goal) {
      window.location.reload();
      return;
    }
    log("ui", "reintentando la lección");
    void launch(goal);
  };

  const applyUserDelta = (ops: Array<Record<string, unknown>>): void => {
    userDeltas.current?.enqueue(ops, (cause) => {
      logError("stage", "no se pudo aplicar el cambio del usuario", cause);
      notifyError("No se pudo guardar el cambio en la escena", { description: toErrorMessage(cause) });
    });
  };

  return {
    busy,
    wordData,
    launch,
    retryRun,
    teardownRun,
    clearDeltas: () => userDeltas.current?.clear(),
    applyUserDelta,
    onStageTick: (timeMs: number, playing: boolean) => scheduler.current?.sync(timeMs, playing),
    setRate: (rate: number) => scheduler.current?.setRate(rate),
    setWorld: (world: World) => scheduler.current?.setWorld(world),
    restorePlayback: (timeMs: number, rate: number, playing: boolean) =>
      scheduler.current?.restorePlayback(timeMs, rate, playing),
    clearWordData: () => setWordData(null),
  };
}
