import { useEffect, useRef } from "react";
import type { AuthMode } from "../../types/auth";
import { useAppStore } from "../../store/useAppStore";
import { useAuthForm } from "../../hooks/useAuthForm";
import { log } from "../../services/logService";
import { CloseIcon } from "../ui/icons";
import { AuthField } from "./AuthField";
import styles from "../../styles/AuthModal.module.css";

interface AuthModalProps {
  mode: AuthMode;
  onClose?: () => void;
}

export function AuthModal({ mode, onClose }: AuthModalProps) {
  const closeAuth = useAppStore((state) => state.closeAuth);
  const {
    current, setCurrent,
    email, setEmail, emailRef,
    password, setPassword,
    name, setName,
    code, setCode,
    codeRequested, notice, busy, submit,
  } = useAuthForm(mode, () => onClose?.());
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => setCurrent(mode), [mode]);

  useEffect(() => {
    log("auth", `diálogo abierto · modo ${mode}`);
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
    return () => {
      window.removeEventListener("keydown", onKey);
      onCloseRef.current?.();
    };
  }, [closeAuth, emailRef]);

  const title = current === "login" ? "Entrar a junxef" : current === "register" ? "Crear cuenta" : "Recuperar acceso";

  return (
    <div
      className={styles.backdrop}
      onMouseDown={(event) => event.target === event.currentTarget && closeAuth()}
    >
      <div className={styles.dialog} ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="auth-title">
        <button className={styles.close} onClick={closeAuth} aria-label="Cerrar">
          <CloseIcon size={20} />
        </button>
        <h2 id="auth-title" className={styles.title}>{title}</h2>

        {notice && <p className={styles.notice} aria-live="polite">{notice}</p>}

        <form className={styles.form} onSubmit={(event) => void submit(event)}>
          <AuthField
            id="auth-email"
            label="Correo"
            inputRef={emailRef}
            name="email"
            type="email"
            autoComplete="email"
            spellCheck={false}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />

          {current === "register" && (
            <AuthField
              id="auth-name"
              label="Nombre"
              name="name"
              autoComplete="name"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          )}

          {current === "reset" && codeRequested && (
            <AuthField
              id="auth-code"
              label="Código de 6 dígitos"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              spellCheck={false}
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
              required
            />
          )}

          {(current !== "reset" || codeRequested) && (
            <AuthField
              id="auth-password"
              label={current === "reset" ? "Nueva contraseña" : "Contraseña"}
              name="password"
              type="password"
              autoComplete={current === "register" ? "new-password" : "current-password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              minLength={5}
              required
            />
          )}

          <button type="submit" className={styles.submit} disabled={busy}>
            {busy && <span className={styles.progress} aria-hidden="true" />}
            {busy
              ? "Un momento…"
              : current === "login"
                ? "Entrar"
                : current === "register"
                  ? "Crear cuenta"
                  : codeRequested ? "Cambiar contraseña" : "Enviar código"}
          </button>
        </form>

        <div className={styles.switch}>
          {current === "login" ? (
            <>
              <button type="button" onClick={() => setCurrent("register")}>Crear cuenta</button>
              <button type="button" onClick={() => setCurrent("reset")}>Olvidé mi contraseña</button>
            </>
          ) : (
            <button type="button" onClick={() => setCurrent("login")}>Ya tengo cuenta</button>
          )}
        </div>
      </div>
    </div>
  );
}
