import { API_PREFIX, CONNECTION_ERROR_MESSAGE } from "./constants";
import { friendlyHttpMessage } from "./handleErrorService";
import { log, logError } from "./logService";
import type { ApiErrorPayload } from "../types/client";

const CSRF_COOKIE = "junxef_csrf";

/** HTTP error with the status attached, so callers can react to 409/401. */
export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = "ApiError";
  }
}

export const readCsrf = (): string => {
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${CSRF_COOKIE}=([^;]+)`));
  return match?.[1] ?? "";
};

/**
 * Single entry point for every HTTP request: JSON headers, CSRF token for
 * mutations, credentialed fetch, logging and friendly error mapping.
 */
export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const method = (init?.method ?? "GET").toUpperCase();
  const headers = new Headers(init?.headers);
  headers.set("Content-Type", "application/json");
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    headers.set("x-csrf-token", readCsrf());
  }
  log("api", `${method} ${path} → enviando`);
  const started = performance.now();
  let response: Response;
  try {
    response = await fetch(`${API_PREFIX}${path}`, {
      ...init,
      method,
      headers,
      credentials: "include",
    });
  } catch (cause) {
    logError("api", `${method} ${path} → sin conexión`, cause);
    throw new Error(CONNECTION_ERROR_MESSAGE);
  }
  const elapsed = Math.round(performance.now() - started);
  log("api", `${method} ${path} → ${response.status} (${elapsed} ms)`);
  if (!response.ok) {
    let bodyMessage: string | undefined;
    try {
      const body = (await response.json()) as ApiErrorPayload;
      bodyMessage = Array.isArray(body.message)
        ? body.message.join(", ")
        : body.message ?? body.error;
    } catch {
      // The body was not JSON; the status is still enough for a message.
    }
    const friendly = friendlyHttpMessage(response.status, bodyMessage);
    logError("api", `${method} ${path} → ${friendly}`);
    throw new ApiError(response.status, friendly);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}
