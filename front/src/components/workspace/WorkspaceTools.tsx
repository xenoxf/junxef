import { ArrowLeft, PanelLeft } from "lucide-react";
import { CaptionIcon, HeadphonesIcon, VolumeIcon } from "../ui/icons";
import styles from "../../styles/WorkspaceTools.module.css";

interface WorkspaceToolsProps {
  boardOpen: boolean;
  piperEnabled: boolean;
  explanationOpen: boolean;
  onOpenSidebar: () => void;
  onTogglePiper: () => void;
  onToggleExplanation: () => void;
  onExitBoard: () => void;
}

export function WorkspaceTools({
  boardOpen,
  piperEnabled,
  explanationOpen,
  onOpenSidebar,
  onTogglePiper,
  onToggleExplanation,
  onExitBoard,
}: WorkspaceToolsProps) {
  return (
    <>
      {boardOpen ? (
        <button
          type="button"
          className={`${styles.floating} ${styles.back}`}
          onClick={onExitBoard}
          aria-label="Volver al chat"
          title="Volver al chat"
          data-testid="exit-board"
        >
          <ArrowLeft size={16} />
          <span>Chat</span>
        </button>
      ) : (
        <button
          type="button"
          className={`${styles.floating} ${styles.menu} ${styles.sidebarOpen}`}
          onClick={onOpenSidebar}
          aria-label="Abrir menú"
          data-testid="open-sidebar"
        >
          <PanelLeft size={18} />
        </button>
      )}

      {boardOpen && (
        <>
          <button
            type="button"
            className={`${styles.floating} ${styles.tts}`}
            onClick={onTogglePiper}
            aria-label={piperEnabled ? "Desactivar voz local Piper" : "Activar voz local Piper"}
            title={piperEnabled ? "Voz local Piper activada" : "Usar voz local Piper (WASM)"}
          >
            {piperEnabled ? <HeadphonesIcon size={19} /> : <VolumeIcon size={19} />}
          </button>
          <button
            type="button"
            className={`${styles.floating} ${styles.explanation}`}
            onClick={onToggleExplanation}
            aria-label={explanationOpen ? "Ocultar explicación en texto" : "Mostrar explicación en texto"}
            title={explanationOpen ? "Ocultar texto" : "Mostrar explicación en texto"}
            aria-pressed={explanationOpen}
          >
            <CaptionIcon size={19} />
          </button>
        </>
      )}
    </>
  );
}
