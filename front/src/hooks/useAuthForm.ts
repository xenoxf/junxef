import { useRef, useState } from "react";
import type { FormEvent } from "react";
import type { AuthMode } from "../types/auth";
import { authService } from "../services/authService";
import { conversationService } from "../services/conversationService";
import { log, logError } from "../services/logService";
import { toErrorMessage } from "../services/handleErrorService";
import { useAppStore } from "../store/useAppStore";
import { notifyError } from "../lib/notify";

/** State + submission flow of the auth dialog, kept out of the JSX. */
export function useAuthForm(mode: AuthMode, onClose: () => void) {
  const closeAuth = useAppStore((state) => state.closeAuth);
  const setUser = useAppStore((state) => state.setUser);
  const setConversations = useAppStore((state) => state.setConversations);

  const [current, setCurrent] = useState<AuthMode>(mode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [codeRequested, setCodeRequested] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    log("auth", `enviando formulario · ${current}`);
    setBusy(true);
    setNotice(null);
    try {
      if (current === "login") {
        const { user } = await authService.login(email, password);
        setUser(user);
        setConversations(await conversationService.list());
        closeAuth();
      } else if (current === "register") {
        const { user } = await authService.register(email, password, name || undefined);
        setUser(user);
        setConversations(await conversationService.list());
        closeAuth();
      } else if (!codeRequested) {
        const result = await authService.requestReset(email);
        setNotice(
          result.devCode
            ? `Código de desarrollo: ${result.devCode}`
            : "Enviamos un código a tu correo si la cuenta existe.",
        );
        setCodeRequested(true);
        setCode("");
      } else {
        await authService.confirmReset(email, code, password);
        setNotice("Contraseña actualizada. Ya puedes entrar.");
        setCurrent("login");
        setCode("");
        setCodeRequested(false);
      }
    } catch (cause) {
      const message = toErrorMessage(cause);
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

  return {
    current, setCurrent,
    email, setEmail, emailRef,
    password, setPassword,
    name, setName,
    code, setCode,
    codeRequested, setCodeRequested,
    notice, busy, submit, onClose,
  };
}
