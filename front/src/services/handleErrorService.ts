import { CONNECTION_ERROR_MESSAGE } from "./constants";

/** Normalises any thrown value into a message safe to show in the UI. */
export function toErrorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

export function isConnectionError(message: string): boolean {
  return message === CONNECTION_ERROR_MESSAGE;
}

/** Turns a non-OK HTTP status into a message a user can act on. */
export function friendlyHttpMessage(status: number, bodyMessage?: string): string {
  if (status >= 500) {
    return `El servidor no responde (${status}). Comprueba que el backend esté en marcha.`;
  }
  if (status === 401) {
    return "Sesión no válida. Vuelve a entrar en tu cuenta.";
  }
  return bodyMessage ?? String(status);
}
