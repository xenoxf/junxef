import type { User } from "../../api/client";
import { LogoutIcon } from "../../ui/icons";

interface SidebarAccountProps {
  user: User | null;
  guest: boolean;
  onLogin: () => void;
  onLogout: () => void;
}

export function SidebarAccount({ user, guest, onLogin, onLogout }: SidebarAccountProps) {
  return (
    <footer className="sidebar-foot">
      {user ? (
        <>
          <div className="account-row">
            <span className="account-avatar" aria-hidden="true">
              {(user.name ?? user.email).trim().charAt(0).toUpperCase() || "?"}
            </span>
            <span className="account-name">{user.name ?? user.email}</span>
          </div>
          <button type="button" className="icon-button logout-button" onClick={onLogout} aria-label="Salir" title="Salir">
            <LogoutIcon size={18} />
          </button>
        </>
      ) : (
        <button type="button" className="ghost-button" onClick={onLogin}>
          {guest ? "Entrar" : "Iniciar sesión"}
        </button>
      )}
    </footer>
  );
}
