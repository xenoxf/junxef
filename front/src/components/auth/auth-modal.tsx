import { useEffect, useRef, useState } from "react";
import type { FormEvent, InputHTMLAttributes, Ref } from "react";
import type { AuthMode } from "../../store/useAppStore";
import { authApi, conversationsApi } from "../../api/client";
import { useAppStore } from "../../store/useAppStore";
import { log, logError } from "../../debug/log";
import { notifyError } from "../../lib/notify";
import { CloseIcon } from "../../ui/icons";

interface Props {
  mode: AuthMode;
  onClose?: () => void;
}

type FieldProps = InputHTMLAttributes<HTMLInputElement> & {
  id: string;
  label: string;
  inputRef?: Ref<HTMLInputElement>;
};

function Field({ id, label, inputRef, ...inputProps }: FieldProps) {
  return (
    <div className="field">
      {/* placeholder=" " enables the floating label via :placeholder-shown */}
      <input id={id} ref={inputRef} placeholder=" " {...inputProps} />
      <label htmlFor={id}>{label}</label>
    </div>
  );
}

export function AuthModal({ mode, onClose }: Props) {
  const closeAuth = useAppStore((state) => state.closeAuth);
  const setUser = useAppStore((state) => state.setUser);
  const refreshConversations = useAppStore((state) => state.setConversations);
  const [current, setCurrent] = useState<AuthMode>(mode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [codeRequested, setCodeRequested] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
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
  }, [closeAuth]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    log("auth", `enviando formulario · ${current}`);
    setBusy(true);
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
      } else if (!codeRequested) {
        const result = await authApi.requestReset(email);
        setNotice(
          result.devCode
            ? `Código de desarrollo: ${result.devCode}`
            : "Enviamos un código a tu correo si la cuenta existe.",
        );
        setCodeRequested(true);
        setCode("");
      } else {
        await authApi.confirmReset(email, code, password);
        setNotice("Contraseña actualizada. Ya puedes entrar.");
        setCurrent("login");
        setCode("");
        setCodeRequested(false);
      }
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      logError("auth", `falló ${current} · ${message}`, cause);
      notifyError(
        current === "login"
          ? "No se pudo entrar"
          : current === "register"
            ? "No se pudo crear la cuenta"
            : "No se pudo recuperar el acceso",
        { description: message },
      );
    } finally {
      log("auth", "formulario finalizado");
      setBusy(false);
    }
  };

  const title = current === "login" ? "Entrar a junxef" : current === "register" ? "Crear cuenta" : "Recuperar acceso";

  return (
    <div className="auth-backdrop" onMouseDown={(event) => event.target === event.currentTarget && closeAuth()}>
      <div className="auth-dialog" ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="auth-title">
        <button className="dialog-close" onClick={closeAuth} aria-label="Cerrar">
          <CloseIcon size={20} />
        </button>
        <h2 id="auth-title">{title}</h2>

        {notice && <p className="auth-notice" aria-live="polite">{notice}</p>}

        <form onSubmit={(event) => void submit(event)}>
          <Field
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
            <Field
              id="auth-name"
              label="Nombre"
              name="name"
              autoComplete="name"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          )}

          {current === "reset" && codeRequested && (
            <Field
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
            <Field
              id="auth-password"
              label={current === "reset" ? "Nueva contraseña" : "Contraseña"}
              name="password"
              type="password"
              autoComplete={current === "register" ? "new-password" : "current-password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              minLength={12}
              required
            />
          )}

          <button type="submit" className="auth-submit" disabled={busy}>
            {busy && <span className="progress-indicator" aria-hidden="true" />}
            {busy
              ? "Un momento…"
              : current === "login"
                ? "Entrar"
                : current === "register"
                  ? "Crear cuenta"
                  : codeRequested ? "Cambiar contraseña" : "Enviar código"}
          </button>
        </form>

        <div className="auth-switch">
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
