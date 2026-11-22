import { useEffect } from "react";
import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { authApi } from "../features/api/client";
import { useAppStore } from "../store/useAppStore";

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const user = useAppStore((state) => state.user);
  const authChecked = useAppStore((state) => state.authChecked);
  const setUser = useAppStore((state) => state.setUser);
  const setAuthChecked = useAppStore((state) => state.setAuthChecked);

  // The check MUST live here: on a direct /app load, App is not mounted yet.
  useEffect(() => {
    if (authChecked) return;
    let active = true;
    authApi
      .me()
      .then(({ user: current }) => {
        if (active) setUser(current);
      })
      .catch(() => {
        if (active) setAuthChecked(true);
      });
    return () => {
      active = false;
    };
  }, [authChecked, setAuthChecked, setUser]);

  if (!authChecked) return <div className="auth-loading">Comprobando sesión…</div>;
  return user ? children : <Navigate to="/login" replace />;
}
