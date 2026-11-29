import { CloseIcon } from "../../ui/icons";

interface SidebarBrandProps {
  onClose: () => void;
}

export function SidebarBrand({ onClose }: SidebarBrandProps) {
  return (
    <div className="sidebar-head">
      <span className="brand" translate="no">junxef</span>
      <button type="button" className="icon-button" onClick={onClose} aria-label="Cerrar menú">
        <CloseIcon size={18} />
      </button>
    </div>
  );
}
