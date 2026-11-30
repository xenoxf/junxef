import { request } from "./client";
import type {
  GuestResult,
  MeResult,
  OkResult,
  PasswordResetRequestResult,
  User,
  UserSession,
} from "../types/auth";

/** Everything the app can do with the authentication API. */
export const authService = {
  guest: () => request<GuestResult>("/auth/guest", { method: "POST", body: "{}" }),
  me: () => request<MeResult>("/auth/me"),
  register: (email: string, password: string, name?: string) =>
    request<MeResult>("/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, password, name }),
    }),
  login: (email: string, password: string) =>
    request<MeResult>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  logout: () => request<OkResult>("/auth/logout", { method: "POST", body: "{}" }),
  sessions: () => request<{ sessions: UserSession[] }>("/auth/sessions"),
  revokeSession: (id: string) =>
    request<OkResult>(`/auth/sessions/${id}`, { method: "DELETE" }),
  requestReset: (email: string) =>
    request<PasswordResetRequestResult>("/auth/password-reset/request", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  confirmReset: (email: string, code: string, newPassword: string) =>
    request<OkResult>("/auth/password-reset/confirm", {
      method: "POST",
      body: JSON.stringify({ email, code, newPassword }),
    }),
};

export type { User };
