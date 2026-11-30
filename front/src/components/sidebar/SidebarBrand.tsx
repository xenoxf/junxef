import { CloseIcon } from "../ui/icons";
import styles from "../../styles/SidebarBrand.module.css";

interface SidebarBrandProps {
  onClose: () => void;
}

export function SidebarBrand({ onClose }: SidebarBrandProps) {
  return (
    <div className={styles.head}>
      <span className={styles.brand} translate="no" data-testid="brand">junxef</span>
      <button type="button" className={styles.iconButton} onClick={onClose} aria-label="Cerrar menú">
        <CloseIcon size={18} />
      </button>
    </div>
  );
}
