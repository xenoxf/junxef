import { z } from "zod";

/** Anonymous, ephemeral session. No accounts, no PII, no cross-device sync. */
export const AnonymousSessionSchema = z
  .object({
    id: z.string().min(16),
    createdAt: z.string().datetime(),
    expiresAt: z.string().datetime(),
    ttlSeconds: z.number().int().positive(),
  })
  .strict();
export type AnonymousSession = z.infer<typeof AnonymousSessionSchema>;

export const DEFAULT_SESSION_TTL_SECONDS = 24 * 60 * 60;
