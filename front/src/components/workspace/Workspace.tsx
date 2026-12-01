import type { KeyboardEvent as ReactKeyboardEvent, ReactNode, Ref } from "react";
import { WorkspaceHeader } from "./WorkspaceHeader";
import { WorkspaceTools } from "./WorkspaceTools";
import type { RunStatus } from "../../types/app";
import styles from "../../styles/Workspace.module.css";

interface WorkspaceProps {
  children: ReactNode;
  stageRef: Ref<HTMLDivElement>;
  hasWorld: boolean;
  switchingLesson: boolean;
  status: RunStatus;
  running: boolean;
  piperEnabled: boolean;
  explanationOpen: boolean;
  boardOpen: boolean;
  onStageKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>) => void;
  onOpenSidebar: () => void;
  onTogglePiper: () => void;
  onToggleExplanation: () => void;
  onExitBoard: () => void;
}

export function Workspace({
  children,
  stageRef,
  hasWorld,
  switchingLesson,
  status,
  running,
  piperEnabled,
  explanationOpen,
  boardOpen,
  onStageKeyDown,
  onOpenSidebar,
  onTogglePiper,
  onToggleExplanation,
  onExitBoard,
}: WorkspaceProps) {
  const stageInteractive = boardOpen && hasWorld;

  return (
    <main className={styles.workspace} id="main">
      <WorkspaceTools
        boardOpen={boardOpen}
        piperEnabled={piperEnabled}
        explanationOpen={explanationOpen}
        onOpenSidebar={onOpenSidebar}
        onTogglePiper={onTogglePiper}
        onToggleExplanation={onToggleExplanation}
        onExitBoard={onExitBoard}
      />
      <WorkspaceHeader status={status} running={running} />

      <div className={boardOpen ? styles.canvas : `${styles.canvas} ${styles.canvasHidden}`}>
        <div
          className={styles.stage}
          ref={stageRef}
          role={stageInteractive ? "button" : undefined}
          tabIndex={stageInteractive ? 0 : -1}
          aria-hidden={stageInteractive ? undefined : true}
          aria-label="Escena animada de la lección. Espacio para reproducir o pausar, flechas para avanzar o retroceder"
          aria-keyshortcuts="Space Enter ArrowLeft ArrowRight Home End"
          onKeyDown={onStageKeyDown}
          data-testid="canvas-stage"
        />
      </div>

      {boardOpen && !hasWorld && switchingLesson && (
        <p className={styles.loading} role="status">Cargando lección…</p>
      )}

      {children}
    </main>
  );
}
