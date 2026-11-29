import { CloseIcon, SparklesIcon } from "../ui/icons";

interface SelectionBarProps {
  label: string;
  onExplain: () => void;
  onClear: () => void;
}

export function SelectionBar({ label, onExplain, onClear }: SelectionBarProps) {
  return (
    <div className="selection-bar" role="status">
      <span>Seleccionado: <strong>{label}</strong></span>
      <button type="button" onClick={onExplain} aria-label="Explicar" title="Explicar este elemento">
        <SparklesIcon size={16} />
      </button>
      <button type="button" aria-label="Deseleccionar" title="Deseleccionar" onClick={onClear}>
        <CloseIcon size={15} />
      </button>
    </div>
  );
}
