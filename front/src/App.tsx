import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { AuthModal } from "./components/auth/AuthModal";
import { Sidebar } from "./components/sidebar";
import { Toaster } from "./components/ui/Toaster";
import {
  ChatView,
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
import { useChat } from "./hooks/useChat";
import { useLessonActions } from "./hooks/useLessonActions";
import { useLessonRun } from "./hooks/useLessonRun";
import { useStage } from "./hooks/useStage";
import { attachmentImageDataUrls, attachmentPromptText } from "./services/attachmentService";
import { formatTime } from "./lib/format";
import { isPiperWebEnabled, setPiperWebEnabled } from "./services/narration/piperWeb";
import { log } from "./services/logService";
import { toTranscript } from "./services/transcriptService";
import { useAppStore } from "./store/useAppStore";
import type { ChatAttachment, LessonRef } from "./types/chat";

export function App() {
  const user = useAppStore((state) => state.user);
  const guest = useAppStore((state) => state.guest);
  const conversations = useAppStore((state) => state.conversations);
  const conversationId = useAppStore((state) => state.conversationId);
  const world = useAppStore((state) => state.world);
  const caption = useAppStore((state) => state.caption);
  const status = useAppStore((state) => state.status);
  const authModal = useAppStore((state) => state.authModal);
  const events = useAppStore((state) => state.events);

  const [sidebarOpen, setSidebarOpen] = useState(() => window.innerWidth > 900);
  const [draft, setDraft] = useState("");
  const [lessonQuery, setLessonQuery] = useState("");
  const [selectedEntity, setSelectedEntity] = useState<{ id: string; label: string } | null>(null);
  const [piperEnabled, setPiperEnabled] = useState(isPiperWebEnabled);
  const [explanationOpen, setExplanationOpen] = useState(true);
  const [switchingLesson, setSwitchingLesson] = useState(false);
  const [boardOpen, setBoardOpen] = useState(false);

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

  const chat = useChat({ ensureConversation: () => bridge.current.ensureConversation() });

  const handleSubmit = (attachments: ChatAttachment[]) => {
    const attachmentText = attachmentPromptText(attachments);
    const fullText = [draft.trim(), attachmentText].filter(Boolean).join("\n\n").trim();
    const imageDataUrls = attachmentImageDataUrls(attachments);
    if (fullText.length === 0 && imageDataUrls.length === 0) return;
    if (boardOpen && running) return;
    const text = fullText.length > 0 ? fullText : "[Adjunto]";
    setDraft("");
    if (boardOpen) {
      void run.launch(text);
      return;
    }
    void chat.send(text, attachments, imageDataUrls);
  };

  const handleOpenLesson = (lesson: LessonRef) => {
    setBoardOpen(true);
    const state = useAppStore.getState();
    if (state.status === "starting" || state.status === "running" || state.runId !== null) return;
    void run.launch(lesson.query);
  };

  useEffect(() => () => {
    bridge.current.clearDeltas();
    bridge.current.teardownRun();
    log("app", "desmontando");
  }, []);

  const handleStageKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      setBoardOpen(false);
      return;
    }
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
        actions={{
          ...actions.lessonActions,
          onOpen: (id) => {
            chat.reset();
            setBoardOpen(false);
            actions.lessonActions.onOpen(id);
          },
        }}
        onClose={() => { log("ui", "cerrando sidebar"); setSidebarOpen(false); }}
        onNewLesson={() => {
          chat.reset();
          setBoardOpen(false);
          actions.startNewLesson();
        }}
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
        boardOpen={boardOpen}
        onStageKeyDown={handleStageKeyDown}
        onOpenSidebar={() => { log("ui", "abriendo sidebar"); setSidebarOpen(true); }}
        onTogglePiper={togglePiper}
        onToggleExplanation={() => setExplanationOpen((open) => !open)}
        onExitBoard={() => setBoardOpen(false)}
      >
        {!boardOpen && (
          <ChatView messages={chat.messages} busy={chat.busy} onOpenLesson={handleOpenLesson} />
        )}

        {boardOpen && (
          <>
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
          </>
        )}

        <Composer
          draft={draft}
          busy={chat.busy || (boardOpen && run.busy)}
          running={boardOpen ? running : false}
          onDraftChange={setDraft}
          onSubmit={handleSubmit}
        />
      </Workspace>

      {authModal && <AuthModal mode={authModal} onClose={() => triggerRef.current?.focus()} />}
      <Toaster />
    </div>
  );
}