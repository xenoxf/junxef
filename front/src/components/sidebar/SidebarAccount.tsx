import type { User } from "../../types/auth";
import { LogoutIcon } from "../ui/icons";
import styles from "../../styles/SidebarAccount.module.css";

interface SidebarAccountProps {
  user: User | null;
  guest: boolean;
  onLogin: () => void;
  onLogout: () => void;
}

export function SidebarAccount({ user, guest, onLogin, onLogout }: SidebarAccountProps) {
  return (
    <footer className={styles.foot} data-testid="sidebar-foot">
      {user ? (
        <>
          <div className={styles.accountRow}>
            <span className={styles.avatar} aria-hidden="true">
              {(user.name ?? user.email).trim().charAt(0).toUpperCase() || "?"}
            </span>
            <span className={styles.name} data-testid="account-name">{user.name ?? user.email}</span>
          </div>
          <button
            type="button"
            className={`${styles.iconButton} ${styles.logout}`}
            onClick={onLogout}
            aria-label="Salir"
            title="Salir"
          >
            <LogoutIcon size={18} />
          </button>
        </>
      ) : (
        <button type="button" className={styles.ghost} onClick={onLogin}>
          {guest ? "Entrar" : "Iniciar sesión"}
        </button>
      )}
    </footer>
  );
}
