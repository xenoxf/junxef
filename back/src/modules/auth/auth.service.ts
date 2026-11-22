import { createHash, createHmac, randomBytes, randomInt } from "node:crypto";
import { ConflictException, Inject, Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import {
  GUEST_TTL_SECONDS,
  GuestSessionSchema,
  SESSION_TTL_SECONDS,
  UserSessionSchema,
  type GuestSession,
  type UserSession,
} from "@junxef/shared";
import { CACHE_PORT, type CachePort } from "../../domain/ports";
import { DUMMY_HASH, hashPassword, verifyPassword } from "./password";
import { MailerService } from "./mailer.service";

export interface User {
  id: string;
  email: string;
  passwordHash: string;
  name?: string;
  createdAt: string;
  emailVerified: boolean;
}

export interface AuthResult {
  user: Omit<User, "passwordHash">;
  session: UserSession;
}

const normalizeEmail = (email: string): string => email.trim().toLowerCase();
const publicUser = (user: User): Omit<User, "passwordHash"> => {
  const { passwordHash: _ignored, ...rest } = user;
  return rest;
};

@Injectable()
export class AuthService {
  private readonly resetSecret = randomBytes(32).toString("hex");

  constructor(
    @Inject(CACHE_PORT) private readonly cache: CachePort,
    private readonly mailer: MailerService,
    private readonly config: ConfigService,
  ) {}

  async register(email: string, password: string, name?: string, guestId?: string): Promise<AuthResult> {
    const normalized = normalizeEmail(email);
    this.assertPassword(password);
    if (await this.findByEmail(normalized)) {
      throw new ConflictException("No se pudo crear la cuenta");
    }
    const user: User = {
      id: `usr_${randomBytes(16).toString("hex")}`,
      email: normalized,
      passwordHash: await hashPassword(password),
      name: name?.trim().slice(0, 80) || undefined,
      createdAt: new Date().toISOString(),
      emailVerified: false,
    };
    await this.saveUser(user);
    if (guestId) await this.claimGuest(guestId, user.id);
    return { user: publicUser(user), session: await this.createSession(user.id) };
  }

  async login(email: string, password: string, guestId?: string): Promise<AuthResult> {
    const user = await this.findByEmail(normalizeEmail(email));
    const valid = user
      ? await verifyPassword(password, user.passwordHash)
      : await verifyPassword(password, DUMMY_HASH);
    if (!user || !valid) throw new UnauthorizedException("Credenciales inválidas");
    if (guestId) await this.claimGuest(guestId, user.id);
    return { user: publicUser(user), session: await this.createSession(user.id) };
  }

  async createGuest(): Promise<GuestSession> {
    const now = Date.now();
    const guest: GuestSession = GuestSessionSchema.parse({
      id: randomBytes(32).toString("hex"),
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + GUEST_TTL_SECONDS * 1000).toISOString(),
    });
    await this.cache.set(`guest:${guest.id}`, JSON.stringify(guest), GUEST_TTL_SECONDS);
    return guest;
  }

  async validateGuest(guestId: string): Promise<GuestSession | null> {
    const raw = await this.cache.get(`guest:${guestId}`);
    if (!raw) return null;
    try {
      return GuestSessionSchema.parse(JSON.parse(raw));
    } catch {
      return null;
    }
  }

  /** Move everything created as a guest into the real account. */
  async claimGuest(guestId: string, userId: string): Promise<void> {
    const key = `conversations:user:${guestId}`;
    const raw = await this.cache.get(key);
    if (!raw) return;
    const ids = JSON.parse(raw) as string[];
    for (const id of ids) {
      const stored = await this.cache.get(`conversation:${id}`);
      if (!stored) continue;
      try {
        const conversation = JSON.parse(stored) as { userId: string; worldId: string };
        conversation.userId = userId;
        await this.cache.set(`conversation:${id}`, JSON.stringify(conversation), 86400);
        await this.cache.set(`world-owner:${conversation.worldId}`, userId, 30 * 24 * 60 * 60);
      } catch {
        // skip malformed records
      }
    }
    const userKey = `conversations:user:${userId}`;
    const userRaw = await this.cache.get(userKey);
    const userIds = userRaw ? (JSON.parse(userRaw) as string[]) : [];
    for (const id of ids) if (!userIds.includes(id)) userIds.push(id);
    await this.cache.set(userKey, JSON.stringify(userIds), 86400);
    await this.cache.del(key);
  }

  async validateSession(sessionId: string): Promise<UserSession | null> {
    const raw = await this.cache.get(`session:${sessionId}`);
    if (!raw) return null;
    try {
      const session = UserSessionSchema.parse(JSON.parse(raw));
      if (new Date(session.expiresAt).getTime() <= Date.now()) {
        await this.cache.del(`session:${sessionId}`);
        return null;
      }
      const ttl = this.config.get<number>("auth.sessionTtlSeconds") ?? SESSION_TTL_SECONDS;
      const refreshed: UserSession = {
        ...session,
        lastSeenAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + ttl * 1000).toISOString(),
      };
      await this.cache.set(`session:${sessionId}`, JSON.stringify(refreshed), ttl);
      return refreshed;
    } catch {
      return null;
    }
  }

  async revokeSession(sessionId: string): Promise<void> {
    await this.cache.del(`session:${sessionId}`);
  }

  async listSessions(userId: string): Promise<UserSession[]> {
    const raw = await this.cache.get(`user-sessions:${userId}`);
    if (!raw) return [];
    const ids = JSON.parse(raw) as string[];
    const sessions = await Promise.all(ids.map((id) => this.cache.get(`session:${id}`)));
    return sessions
      .filter((value): value is string => Boolean(value))
      .flatMap((value) => {
        try {
          return [UserSessionSchema.parse(JSON.parse(value))];
        } catch {
          return [];
        }
      });
  }

  async findUserById(id: string): Promise<User | null> {
    const raw = await this.cache.get(`user:${id}`);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as User;
    } catch {
      return null;
    }
  }

  async requestPasswordReset(email: string): Promise<{ devCode?: string }> {
    const normalized = normalizeEmail(email);
    const code = String(randomInt(100000, 1_000_000));
    const hash = this.hashResetCode(normalized, code);
    const exists = Boolean(await this.findByEmail(normalized));
    if (exists) {
      await this.cache.set(`reset:${normalized}`, hash, 600);
      await this.mailer.sendPasswordReset(normalized, code);
    }
    // Never reveal whether the account exists.
    const dev = process.env.NODE_ENV !== "production" && !this.mailer.configured;
    return dev ? { devCode: code } : {};
  }

  async resetPassword(email: string, code: string, newPassword: string): Promise<void> {
    this.assertPassword(newPassword);
    const normalized = normalizeEmail(email);
    const stored = await this.cache.get(`reset:${normalized}`);
    if (!stored || stored !== this.hashResetCode(normalized, code)) {
      throw new UnauthorizedException("Código inválido o expirado");
    }
    const user = await this.findByEmail(normalized);
    if (!user) throw new UnauthorizedException("Código inválido o expirado");
    await this.saveUser({ ...user, passwordHash: await hashPassword(newPassword) });
    await this.cache.del(`reset:${normalized}`);
  }

  private assertPassword(password: string): void {
    const min = this.config.get<number>("auth.passwordMinLength") ?? 12;
    if (typeof password !== "string" || password.length < min) {
      throw new ConflictException(`La contraseña debe tener al menos ${min} caracteres`);
    }
  }

  private hashResetCode(email: string, code: string): string {
    return createHash("sha256")
      .update(createHmac("sha256", this.resetSecret).update(`${email}:${code}`).digest())
      .digest("hex");
  }

  private async findByEmail(email: string): Promise<User | null> {
    const id = await this.cache.get(`user-email:${email}`);
    return id ? this.findUserById(id) : null;
  }

  private async saveUser(user: User): Promise<void> {
    await this.cache.set(`user:${user.id}`, JSON.stringify(user));
    await this.cache.set(`user-email:${user.email}`, user.id);
  }

  private async createSession(userId: string): Promise<UserSession> {
    const ttl = this.config.get<number>("auth.sessionTtlSeconds") ?? SESSION_TTL_SECONDS;
    const now = Date.now();
    const session: UserSession = UserSessionSchema.parse({
      id: randomBytes(32).toString("hex"),
      userId,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + ttl * 1000).toISOString(),
      lastSeenAt: new Date(now).toISOString(),
    });
    await this.cache.set(`session:${session.id}`, JSON.stringify(session), ttl);
    const raw = await this.cache.get(`user-sessions:${userId}`);
    const ids = raw ? (JSON.parse(raw) as string[]) : [];
    if (!ids.includes(session.id)) ids.push(session.id);
    await this.cache.set(`user-sessions:${userId}`, JSON.stringify(ids), ttl);
    return session;
  }
}
