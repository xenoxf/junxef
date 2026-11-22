import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { useAppStore } from "../store/useAppStore";

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const user = useAppStore((state) => state.user);
  const authChecked = useAppStore((state) => state.authChecked);

  if (!authChecked) return <div className="auth-loading">Comprobando sesión…</div>;
  return user ? children : <Navigate to="/login" replace />;
}
