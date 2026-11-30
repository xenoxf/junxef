import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { AuthModal } from "./components/auth/AuthModal";
import { Sidebar } from "./components/sidebar";
import { Toaster } from "./components/ui/Toaster";
import {
  Composer,
  EmptyState,
  ExplanationPanel,
  LessonCaption,
  LessonPlayer,
  SelectionBar,
  Workspace,
} from "./components/workspace";
import { createAppBridge } from "./hooks/appBridge";
import { useAppBoot } from "./hooks/useAppBoot";
import { useLessonActions } from "./hooks/useLessonActions";
import { useLessonRun } from "./hooks/useLessonRun";
import { useStage } from "./hooks/useStage";
import { formatTime, SPEEDS } from "./lib/format";
import { isPiperWebEnabled, setPiperWebEnabled } from "./services/narration/piperWeb";
import { log } from "./services/logService";
import { toTranscript } from "./services/transcriptService";
import { useAppStore } from "./store/useAppStore";

/**
 * Composition root. All behaviour lives in focused hooks; this file only wires
 * their results into presentational components.
 */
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
  const [lessonQuery, setLessonQuery] = useState("");
  const [selectedEntity, setSelectedEntity] = useState<{ id: string; label: string } | null>(null);
  const [piperEnabled, setPiperEnabled] = useState(isPiperWebEnabled);
  const [explanationOpen, setExplanationOpen] = useState(true);
  // While a lesson is loading, keep the composer where it was and suppress the
  // "new lesson" prompt: otherwise switching chats flashes the empty layout.
  const [switchingLesson, setSwitchingLesson] = useState(false);

  const stageHost = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const bridge = useRef(createAppBridge());
  const runRef = useRef<ReturnType<typeof useLessonRun> | null>(null);

  const running = status === "running" || status === "starting";
  const transcript = useMemo(() => toTranscript(events), [events]);

  useAppBoot();

  const stage = useStage(stageHost, {
    onSelect: (id) => {
      if (!id) {
        setSelectedEntity(null);
        return;
      }
      const entity = useAppStore.getState().world?.entities[id];
      setSelectedEntity({ id, label: entity?.meta?.label ?? entity?.meta?.component ?? id });
    },
    onMove: (id, x, y) => {
      void runRef.current?.applyUserDelta([{ op: "entity.update", id, patch: { transform: { x, y } } }]);
    },
    onCamera: (x, y, zoom) => {
      void runRef.current?.applyUserDelta([{ op: "camera.set", x, y, zoom }]);
    },
    onExplain: (id) => {
      const entity = useAppStore.getState().world?.entities[id];
      const label = entity?.meta?.label ?? entity?.meta?.component ?? id;
      void runRef.current?.launch(`Explícame este elemento de la escena: ${label}`);
    },
    onTick: (timeMs, playing) => bridge.current.onStageTick(timeMs, playing),
    onWorldRendered: (nextWorld) => runRef.current?.setWorld(nextWorld),
    onRestorePlayback: (timeMs, playbackRate, playing) =>
      runRef.current?.restorePlayback(timeMs, playbackRate, playing),
  });

  const run = useLessonRun({
    stage,
    bridge,
    getLessonQuery: () => lessonQuery,
    getDraft: () => draft,
    onClearDraft: () => setDraft(""),
  });
  runRef.current = run;

  const actions = useLessonActions({
    stage,
    bridge,
    getLessonQuery: () => lessonQuery,
    clearWordData: run.clearWordData,
    clearDeltas: run.clearDeltas,
    onQueryChange: setLessonQuery,
    onSwitchingLesson: setSwitchingLesson,
    onCloseSidebarOnMobile: () => setSidebarOpen(false),
  });

  bridge.current = {
    onStageTick: run.onStageTick,
    teardownRun: run.teardownRun,
    clearDeltas: run.clearDeltas,
    retryRun: run.retryRun,
    ensureConversation: actions.ensureConversation,
    fetchWorld: actions.fetchWorld,
    startNewLesson: actions.startNewLesson,
    logout: () => void actions.logout(),
  };

  useEffect(() => () => {
    bridge.current.clearDeltas();
    bridge.current.teardownRun();
    log("app", "desmontando");
  }, []);

  const handleStageKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!world) return;
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      stage.togglePlay();
    } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      const step = event.key === "ArrowRight" ? 5000 : -5000;
      stage.seek(Math.min(stage.duration, Math.max(0, (stage.stage()?.time() ?? stage.playhead) + step)));
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      stage.seek(event.key === "Home" ? 0 : stage.duration);
    }
  };

  const cycleRate = () => {
    const index = SPEEDS.indexOf(rate as (typeof SPEEDS)[number]);
    const next = index < 0 ? SPEEDS[0]! : SPEEDS[(index + 1) % SPEEDS.length]!;
    useAppStore.getState().setRate(next);
    stage.setRate(next);
    run.setRate(next);
    log("ui", `velocidad ${next}×`);
  };

  const togglePiper = () => {
    const next = !piperEnabled;
    setPiperWebEnabled(next);
    setPiperEnabled(next);
    log("voz", next ? "Piper local activado" : "Piper local desactivado");
  };

  const openAuth = (mode: "login" | "register" | "reset") => {
    triggerRef.current = document.activeElement as HTMLElement;
    useAppStore.getState().openAuth(mode);
  };

  return (
    <div className={sidebarOpen ? "app-shell" : "app-shell sidebar-closed"} data-testid="app-shell">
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
        actions={actions.lessonActions}
        onClose={() => { log("ui", "cerrando sidebar"); setSidebarOpen(false); }}
        onNewLesson={actions.startNewLesson}
        onQueryChange={actions.changeQuery}
        onLogin={() => openAuth("login")}
        onLogout={() => void actions.logout()}
      />

      <Workspace
        stageRef={stageHost}
        hasWorld={Boolean(world)}
        switchingLesson={switchingLesson}
        status={status}
        running={running}
        piperEnabled={piperEnabled}
        explanationOpen={explanationOpen}
        onStageKeyDown={handleStageKeyDown}
        onOpenSidebar={() => { log("ui", "abriendo sidebar"); setSidebarOpen(true); }}
        onTogglePiper={togglePiper}
        onToggleExplanation={() => setExplanationOpen((open) => !open)}
      >
        {!world && !switchingLesson && <EmptyState />}

        {world && stage.duration > 0 && (
          <LessonPlayer
            playing={stage.playing}
            playhead={stage.playhead}
            duration={stage.duration}
            onToggle={stage.togglePlay}
            onRepeat={() => stage.repeatFromHere(world)}
            onSeek={stage.seek}
            timeLabel={formatTime}
          />
        )}

        <LessonCaption caption={caption} world={world} wordData={run.wordData} playhead={stage.playhead} />

        {world && !switchingLesson && explanationOpen && (
          <ExplanationPanel
            segments={world.narration}
            liveEntries={transcript}
            playhead={stage.playhead}
            playing={stage.playing}
            generating={running}
            onSeek={stage.seek}
            onClose={() => setExplanationOpen(false)}
            timeLabel={formatTime}
          />
        )}

        {selectedEntity && (
          <SelectionBar
            label={selectedEntity.label}
            onExplain={() => {
              const entity = useAppStore.getState().world?.entities[selectedEntity.id];
              const label = entity?.meta?.label ?? entity?.meta?.component ?? selectedEntity.id;
              void run.launch(`Explícame este elemento de la escena: ${label}`);
            }}
            onClear={stage.clearSelection}
          />
        )}

        <Composer
          draft={draft}
          rate={rate}
          busy={run.busy}
          running={running}
          hasWorld={Boolean(world) || switchingLesson}
          onDraftChange={setDraft}
          onSubmit={() => void run.launch(draft)}
          onCycleRate={cycleRate}
        />
      </Workspace>

      {authModal && <AuthModal mode={authModal} onClose={() => triggerRef.current?.focus()} />}
      <Toaster />
    </div>
  );
}
