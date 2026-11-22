import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { authApi } from "../features/api/client";
import { useAppStore } from "../store/useAppStore";

interface Props {
  mode: "login" | "register" | "reset";
}

export function AuthPage({ mode }: Props) {
  const navigate = useNavigate();
  const setUser = useAppStore((state) => state.setUser);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [devCode, setDevCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const title = mode === "login" ? "Bienvenido de nuevo" : mode === "register" ? "Crea tu cuenta" : "Recupera tu acceso";

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === "login") {
        const { user } = await authApi.login(email, password);
        setUser(user);
        navigate("/app");
      } else if (mode === "register") {
        const { user } = await authApi.register(email, password, name || undefined);
        setUser(user);
        navigate("/app");
      } else if (!code) {
        const result = await authApi.requestReset(email);
        setDevCode(result.devCode ?? null);
        setDone(true);
      } else {
        await authApi.confirmReset(email, code, password);
        setDone(true);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <Link className="brand" to="/">junxef</Link>
      <form className="auth-card" onSubmit={(event) => void submit(event)}>
        <h1>{title}</h1>

        {mode === "reset" && done && !code ? (
          <p className="auth-info">
            Si la cuenta existe, se envió un código. {devCode && <strong>Código de desarrollo: {devCode}</strong>}
          </p>
        ) : null}
        {mode === "reset" && done && code ? (
          <p className="auth-info">Contraseña actualizada. Ya puedes iniciar sesión.</p>
        ) : null}

        {!(mode === "reset" && done) && (
          <>
            <label>
              Correo
              <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
            </label>
            {mode === "register" && (
              <label>
                Nombre (opcional)
                <input value={name} onChange={(event) => setName(event.target.value)} />
              </label>
            )}
            {mode === "reset" && code && (
              <label>
                Código de 6 dígitos
                <input value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} required />
              </label>
            )}
            {(mode !== "reset" || code) && (
              <label>
                {mode === "reset" ? "Nueva contraseña" : "Contraseña"}
                <input
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  minLength={12}
                  required
                />
              </label>
            )}
            {error && <div className="error">{error}</div>}
            <button type="submit" disabled={busy}>
              {busy ? "Un momento…" : mode === "login" ? "Entrar" : mode === "register" ? "Crear cuenta" : code ? "Cambiar contraseña" : "Enviar código"}
            </button>
          </>
        )}

        {mode === "reset" && !code && !done && (
          <button type="button" className="link-button" onClick={() => setCode("000000")}>Ya tengo un código</button>
        )}
        {mode === "reset" && (done || code) && <Link to="/login">Volver a iniciar sesión</Link>}

        {mode !== "reset" && (
          <p className="auth-switch">
            {mode === "login" ? (
              <>¿No tienes cuenta? <Link to="/register">Regístrate</Link> · <Link to="/reset">Olvidé mi contraseña</Link></>
            ) : (
              <>¿Ya tienes cuenta? <Link to="/login">Inicia sesión</Link></>
            )}
          </p>
        )}
      </form>
    </div>
  );
}
