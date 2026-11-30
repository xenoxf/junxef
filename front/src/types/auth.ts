/** Authentication data shared by the auth service, the store and the UI. */

export interface User {
  id: string;
  email: string;
  name?: string;
  createdAt: string;
  emailVerified: boolean;
}

export interface UserSession {
  id: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
  lastSeenAt: string;
  deviceLabel?: string;
}

export type AuthMode = "login" | "register" | "reset";

export interface MeResult {
  user: User;
}

export interface GuestResult {
  guestId: string;
}

export interface OkResult {
  ok: boolean;
}

export interface PasswordResetRequestResult {
  devCode?: string;
}
