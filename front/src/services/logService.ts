const PREFIX = "[junxef]";

export function log(scope: string, message: string, data?: unknown): void {
  console.log(`${PREFIX} ${scope} · ${message}`, data ?? "");
}

export function logDev(scope: string, message: string, data?: unknown): void {
  if (import.meta.env.DEV) log(scope, message, data);
}

export function logError(scope: string, message: string, error?: unknown): void {
  console.log(`${PREFIX} ${scope} · ERROR · ${message}`, error ?? "");
}
