import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { AuthMode } from "../../store/useAppStore";
import { authApi, conversationsApi } from "../api/client";
import { useAppStore } from "../../store/useAppStore";

interface Props {
  mode: AuthMode;
}

export function AuthModal({ mode }: Props) {
  const closeAuth = useAppStore((state) => state.closeAuth);
  const setUser = useAppStore((state) => state.setUser);
  const refreshConversations = useAppStore((state) => state.setConversations);
  const [current, setCurrent] = useState<AuthMode>(mode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    emailRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeAuth();
        return;
      }
      if (event.key !== "Tab" || !dialogRef.current) return;
      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), a[href]'),
      );
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [closeAuth]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (current === "login") {
        const { user } = await authApi.login(email, password);
        setUser(user);
        refreshConversations(await conversationsApi.list());
        closeAuth();
      } else if (current === "register") {
        const { user } = await authApi.register(email, password, name || undefined);
        setUser(user);
        refreshConversations(await conversationsApi.list());
        closeAuth();
      } else if (!code) {
        const result = await authApi.requestReset(email);
        setNotice(
          result.devCode
            ? `Código de desarrollo: ${result.devCode}`
            : "Enviamos un código a tu correo si la cuenta existe.",
        );
        setCode("pending");
      } else {
        await authApi.confirmReset(email, code, password);
        setNotice("Contraseña actualizada. Ya puedes entrar.");
        setCurrent("login");
        setCode("");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const title = current === "login" ? "Entrar a junxef" : current === "register" ? "Crear cuenta" : "Recuperar acceso";

  return (
    <div className="auth-backdrop" onMouseDown={(event) => event.target === event.currentTarget && closeAuth()}>
      <div className="auth-dialog" ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="auth-title">
        <button className="dialog-close" onClick={closeAuth} aria-label="Cerrar">×</button>
        <h2 id="auth-title">{title}</h2>

        {notice && <p className="auth-notice" aria-live="polite">{notice}</p>}

        <form onSubmit={(event) => void submit(event)}>
          <label htmlFor="auth-email">Correo</label>
          <input
            id="auth-email"
            ref={emailRef}
            name="email"
            type="email"
            autoComplete="email"
            spellCheck={false}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />

          {current === "register" && (
            <>
              <label htmlFor="auth-name">Nombre</label>
              <input
                id="auth-name"
                name="name"
                autoComplete="name"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </>
          )}

          {current === "reset" && code && code !== "pending" && (
            <>
              <label htmlFor="auth-code">Código de 6 dígitos</label>
              <input
                id="auth-code"
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                spellCheck={false}
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                required
              />
            </>
          )}

          {(current !== "reset" || (code && code !== "pending")) && (
            <>
              <label htmlFor="auth-password">
                {current === "reset" ? "Nueva contraseña" : "Contraseña"}
              </label>
              <input
                id="auth-password"
                name="password"
                type="password"
                autoComplete={current === "register" ? "new-password" : "current-password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                minLength={12}
                required
              />
            </>
          )}

          {error && <p className="auth-error" role="alert" aria-live="polite">{error}</p>}
          <button type="submit" disabled={busy}>
            {busy ? "Un momento…" : current === "login" ? "Entrar" : current === "register" ? "Crear cuenta" : code ? "Cambiar contraseña" : "Enviar código"}
          </button>
        </form>

        <div className="auth-switch">
          {current === "login" ? (
            <>
              <button type="button" onClick={() => { setCurrent("register"); setError(null); }}>Crear cuenta</button>
              <button type="button" onClick={() => { setCurrent("reset"); setError(null); }}>Olvidé mi contraseña</button>
            </>
          ) : (
            <button type="button" onClick={() => { setCurrent("login"); setError(null); }}>Ya tengo cuenta</button>
          )}
        </div>
      </div>
    </div>
  );
}
