import { z } from "zod";

/** Server-side session bound to an authenticated user. */
export const UserSessionSchema = z
  .object({
    id: z.string().min(32),
    userId: z.string().min(1),
    createdAt: z.string().datetime(),
    expiresAt: z.string().datetime(),
    lastSeenAt: z.string().datetime(),
    deviceLabel: z.string().optional(),
  })
  .strict();
export type UserSession = z.infer<typeof UserSessionSchema>;

export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
export const SESSION_COOKIE = "junxef_session";
export const CSRF_COOKIE = "junxef_csrf";
