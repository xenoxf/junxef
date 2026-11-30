import { PanelLeft, Search, X } from "lucide-react";
import styles from "../../styles/SidebarBrand.module.css";

interface SidebarBrandProps {
  onClose: () => void;
}

export function SidebarBrand({ onClose }: SidebarBrandProps) {
  return (
    <div className={styles.head}>
      <span className={styles.brand} translate="no" data-testid="brand">Junxef</span>
      <button type="button" className={styles.iconButton} onClick={onClose} aria-label="Cerrar menú">
        <PanelLeft size={18} />
      </button>
    </div>
  );
}
