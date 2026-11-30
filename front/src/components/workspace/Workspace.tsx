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
  onStageKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>) => void;
  onOpenSidebar: () => void;
  onTogglePiper: () => void;
  onToggleExplanation: () => void;
}

/** Layout shell around the scene: tools, status, stage host and floating UI. */
export function Workspace({
  children,
  stageRef,
  hasWorld,
  switchingLesson,
  status,
  running,
  piperEnabled,
  explanationOpen,
  onStageKeyDown,
  onOpenSidebar,
  onTogglePiper,
  onToggleExplanation,
}: WorkspaceProps) {
  return (
    <main className={styles.workspace} id="main">
      <WorkspaceTools
        piperEnabled={piperEnabled}
        explanationOpen={explanationOpen}
        onOpenSidebar={onOpenSidebar}
        onTogglePiper={onTogglePiper}
        onToggleExplanation={onToggleExplanation}
      />
      <WorkspaceHeader status={status} running={running} />

      <div className={styles.canvas}>
        <div
          className={styles.stage}
          ref={stageRef}
          role={hasWorld ? "button" : undefined}
          tabIndex={hasWorld ? 0 : -1}
          aria-hidden={hasWorld ? undefined : true}
          aria-label="Escena animada de la lección. Espacio para reproducir o pausar, flechas para avanzar o retroceder"
          aria-keyshortcuts="Space Enter ArrowLeft ArrowRight Home End"
          onKeyDown={onStageKeyDown}
          data-testid="canvas-stage"
        />
      </div>

      {!hasWorld && switchingLesson && (
        <p className={styles.loading} role="status">Cargando lección…</p>
      )}

      {children}
    </main>
  );
}
