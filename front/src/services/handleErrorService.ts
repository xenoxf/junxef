import { CONNECTION_ERROR_MESSAGE } from "./constants";

export function toErrorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

export function isConnectionError(message: string): boolean {
  return message === CONNECTION_ERROR_MESSAGE;
}

export function friendlyHttpMessage(status: number, bodyMessage?: string): string {
  if (status >= 500) {
    return `El servidor no responde (${status}). Comprueba que el backend esté en marcha.`;
  }
  if (status === 401) {
    return "Sesión no válida. Vuelve a entrar en tu cuenta.";
  }
  return bodyMessage ?? String(status);
}
