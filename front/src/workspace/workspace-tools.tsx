import { CaptionIcon, HeadphonesIcon, MenuIcon, VolumeIcon } from "../ui/icons";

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
        className="floating-icon menu-fab sidebar-open"
        onClick={onOpenSidebar}
        aria-label="Abrir menú"
      >
        <MenuIcon size={19} />
      </button>
      <button
        className="floating-icon tts-fab"
        onClick={onTogglePiper}
        aria-label={piperEnabled ? "Desactivar voz local Piper" : "Activar voz local Piper"}
        title={piperEnabled ? "Voz local Piper activada" : "Usar voz local Piper (WASM)"}
      >
        {piperEnabled ? <HeadphonesIcon size={19} /> : <VolumeIcon size={19} />}
      </button>
      <button
        className="floating-icon explanation-fab"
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
