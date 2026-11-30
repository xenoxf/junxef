import { PanelLeft, Search, X } from "lucide-react";
import styles from "../../styles/SidebarBrand.module.css";

interface SidebarBrandProps {
  onClose: () => void;
}

export function SidebarBrand({ onClose }: SidebarBrandProps) {
  return (
    <div className={styles.head}>
      <span className={styles.brand} translate="no" data-testid="brand">junxef</span>
      <div className={styles.menu}>
        <PanelLeft size={18} />
        <Search size={18} />
      </div>
      <button type="button" className={styles.iconButton} onClick={onClose} aria-label="Cerrar menú">
        <X size={18} />
      </button>
    </div>
  );
}
