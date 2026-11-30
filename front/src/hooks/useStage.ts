import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import type { World } from "@junxef/shared";
import type { Stage } from "../services/scene/stage";
import { createStage } from "../services/scene/createStage";
import { log, logError } from "../services/logService";
import { toErrorMessage } from "../services/handleErrorService";
import { notifyError } from "../lib/notify";
import { useAppStore } from "../store/useAppStore";

export interface StageCallbacks {
  onSelect: (id: string | null) => void;
  onMove: (id: string, x: number, y: number) => void;
  onCamera: (x: number, y: number, zoom: number) => void;
  onExplain: (id: string) => void;
  /** Called on every stage tick: keeps the narration scheduler in sync. */
  onTick: (timeMs: number, playing: boolean) => void;
  onWorldRendered: (world: World) => void;
  onRestorePlayback: (timeMs: number, rate: number, playing: boolean) => void;
}

export interface StageController {
  playhead: number;
  duration: number;
  playing: boolean;
  stage: () => Stage | null;
  togglePlay: () => void;
  repeatFromHere: (world: World | null) => void;
  seek: (ms: number) => void;
  setRate: (rate: number) => void;
  pause: () => void;
  clear: () => void;
  capture: () => Promise<string | null>;
  clearSelection: () => void;
  setPlaying: (playing: boolean) => void;
  setTransport: (playhead: number, duration: number, playing: boolean) => void;
}

/** Owns the SVG/Pixi stage, its clock and the transport UI state. */
export function useStage(
  stageHost: RefObject<HTMLDivElement | null>,
  callbacks: StageCallbacks,
): StageController {
  const [playhead, setPlayhead] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playing, setPlaying] = useState(false);
  const stage = useRef<Stage | null>(null);
  const stageKind = useRef<"svg" | "pixi">("svg");
  const tickUnsub = useRef<(() => void) | null>(null);
  const mountStageRef = useRef<(kind: "svg" | "pixi") => Promise<void>>(async () => undefined);
  const lastUiTick = useRef(0);
  const playingRef = useRef(false);
  const hadWorld = useRef(false);
  const callbacksRef = useRef(callbacks);
  callbacksRef.current = callbacks;

  useEffect(() => {
    let cancelled = false;
    const mountStage = async (kind: "svg" | "pixi"): Promise<void> => {
      if (stageKind.current === kind && stage.current) return;
      tickUnsub.current?.();
      tickUnsub.current = null;
      // Preserve the transport across a renderer swap: without this the new
      // stage starts at 0 while the UI still reports "playing".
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
        onSelect: (id) => callbacksRef.current.onSelect(id),
        onMove: (id, x, y) => callbacksRef.current.onMove(id, x, y),
        onCamera: (x, y, zoom) => callbacksRef.current.onCamera(x, y, zoom),
        onExplain: (id) => callbacksRef.current.onExplain(id),
      });
      tickUnsub.current = created.onTick((timeMs) => {
        const isPlaying = created.isPlaying();
        callbacksRef.current.onTick(timeMs, isPlaying);
        const now = performance.now();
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
        callbacksRef.current.onWorldRendered(current);
        setDuration(created.duration());
      }
      // Restore clock and voice together so narration never drifts from the
      // scene when svg <-> pixi is swapped mid-lesson.
      created.setRate(savedRate);
      created.seek(savedTime);
      if (savedPlaying) created.play();
      else created.pause();
      callbacksRef.current.onRestorePlayback(savedTime, savedRate, savedPlaying);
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
        description: toErrorMessage(cause),
        onRetry: () => window.location.reload(),
      });
    });
    return () => {
      cancelled = true;
      tickUnsub.current?.();
      stage.current?.destroy();
      stage.current = null;
      log("stage", "escenario destruido");
    };
  }, [stageHost]);

  const world = useAppStore((state) => state.world);
  useEffect(() => {
    if (world) {
      if (stageKind.current !== world.renderer) {
        void mountStageRef.current(world.renderer).catch((cause) => {
          logError("stage", "no se pudo cambiar el renderer", cause);
          notifyError("No se pudo cambiar el escenario", { description: toErrorMessage(cause) });
        });
      }
      stage.current?.render(world);
      callbacksRef.current.onWorldRendered(world);
      setDuration(stage.current?.duration() ?? 0);
      log("stage", `world actualizado · r${world.revision} · ${Object.keys(world.entities).length} entidades`);
      if (!hadWorld.current && stageHost.current) {
        stageHost.current.setAttribute("data-scene-enter", "true");
        log("anim", "scene-in disparada");
      }
      hadWorld.current = true;
    } else {
      hadWorld.current = false;
      stage.current?.clear();
      stageHost.current?.removeAttribute("data-scene-enter");
      log("stage", "escenario limpiado");
    }
  }, [world, stageHost]);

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

  const repeatFromHere = (currentWorld: World | null) => {
    const current = stage.current;
    if (!current) return;
    const active = currentWorld?.narration.find(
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

  return {
    playhead,
    duration,
    playing,
    stage: () => stage.current,
    togglePlay,
    repeatFromHere,
    seek,
    setRate: (rate) => stage.current?.setRate(rate),
    pause: () => { stage.current?.pause(); setPlaying(false); },
    clear: () => stage.current?.clear(),
    capture: async () => stage.current?.capture() ?? null,
    clearSelection: () => stage.current?.clearSelection?.(),
    setPlaying: (nextPlaying) => {
      setPlaying(nextPlaying);
      playingRef.current = nextPlaying;
    },
    setTransport: (nextPlayhead, nextDuration, nextPlaying) => {
      setPlayhead(nextPlayhead);
      setDuration(nextDuration);
      setPlaying(nextPlaying);
      playingRef.current = nextPlaying;
    },
  };
}
