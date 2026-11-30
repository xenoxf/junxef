import { CaptionIcon, HeadphonesIcon, MenuIcon, VolumeIcon } from "../ui/icons";
import styles from "../../styles/WorkspaceTools.module.css";
import { PanelLeft } from "lucide-react";

interface WorkspaceToolsProps {
  piperEnabled: boolean;
  explanationOpen: boolean;
  onOpenSidebar: () => void;
  onTogglePiper: () => void;
  onToggleExplanation: () => void;
}

export function WorkspaceTools({
  piperEnabled,
  explanationOpen,
  onOpenSidebar,
  onTogglePiper,
  onToggleExplanation,
}: WorkspaceToolsProps) {
  return (
    <>
      <button
        type="button"
        className={`${styles.floating} ${styles.menu} ${styles.sidebarOpen}`}
        onClick={onOpenSidebar}
        aria-label="Abrir menú"
        data-testid="open-sidebar"
      >
        <PanelLeft size={18} />
      </button>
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
  );
}
