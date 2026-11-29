import type { Theme } from "../store/useAppStore";
import {
  DarkModeIcon,
  HeadphonesIcon,
  LightModeIcon,
  MenuIcon,
  VolumeIcon,
} from "../ui/icons";

interface WorkspaceToolsProps {
  theme: Theme;
  piperEnabled: boolean;
  onOpenSidebar: () => void;
  onToggleTheme: () => void;
  onTogglePiper: () => void;
}

export function WorkspaceTools({
  theme,
  piperEnabled,
  onOpenSidebar,
  onToggleTheme,
  onTogglePiper,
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
        className="floating-icon theme-fab"
        onClick={onToggleTheme}
        aria-label={theme === "dark" ? "Cambiar a tema claro" : "Cambiar a tema oscuro"}
        title={theme === "dark" ? "Tema claro" : "Tema oscuro"}
      >
        {theme === "dark" ? <LightModeIcon size={19} /> : <DarkModeIcon size={19} />}
      </button>
      <button
        className="floating-icon tts-fab"
        onClick={onTogglePiper}
        aria-label={piperEnabled ? "Desactivar voz local Piper" : "Activar voz local Piper"}
        title={piperEnabled ? "Voz local Piper activada" : "Usar voz local Piper (WASM)"}
      >
        {piperEnabled ? <HeadphonesIcon size={19} /> : <VolumeIcon size={19} />}
      </button>
    </>
  );
}
