import { createHash, createHmac, randomBytes, randomInt } from "node:crypto";
import { BadRequestException, ConflictException, Inject, Injectable, Optional, UnauthorizedException } from "@nestjs/common";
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
import { ConversationStore } from "../../infrastructure/postgres/conversation-store.js";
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

// Coincide con el TTL de AgentService.save: el historial de una cuenta no debe
// desaparecer al día (el índice usaba 86400 s antes de la migración).
const HISTORY_TTL_SECONDS = 30 * 24 * 60 * 60;
const RESET_WINDOW_SECONDS = 15 * 60;
const RESET_MAX_PER_ACCOUNT = 5;

const normalizeEmail = (email: string): string => email.trim().toLowerCase();
const publicUser = (user: User): Omit<User, "passwordHash"> => {
  const { passwordHash: _ignored, ...rest } = user;
  return rest;
};

@Injectable()
export class AuthService {
  private readonly resetSecret: string;

  constructor(
    @Inject(CACHE_PORT) private readonly cache: CachePort,
    private readonly mailer: MailerService,
    private readonly config: ConfigService,
    // Global desde PostgresModule; opcional para el modo memoria y los tests.
    @Optional() private readonly store?: ConversationStore,
  ) {
    this.resetSecret = this.config.get<string>("auth.resetSecret") ?? randomBytes(32).toString("hex");
  }

  async register(email: string, password: string, name?: string, guestId?: string): Promise<AuthResult> {
    const normalized = normalizeEmail(email);
    this.assertPassword(password);
    // Equalize timing so account existence cannot be measured by response time.
    const existing = await this.findByEmail(normalized);
    if (!existing) await verifyPassword(password, DUMMY_HASH);
    if (existing) {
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

  /** Move everything created as a guest into the real account (cache + Postgres). */
  async claimGuest(guestId: string, userId: string): Promise<void> {
    if (!guestId || !userId || guestId === userId) return;
    // Never trust a raw cookie value: it must be a live guest session.
    if (!(await this.validateGuest(guestId))) return;

    // AgentService.get prioriza Postgres: sin este UPDATE el usuario recibe
    // 403 en todas sus lecciones tras registrarse. En modo memoria el store
    // no está listo y simplemente no hace nada.
    let migrated: Array<{ id: string; sessionId: string; worldId: string }> = [];
    if (this.store?.enabled) {
      try {
        migrated = await this.store.claimOwner(guestId, userId);
      } catch (cause) {
        // Un fallo de base de datos no debe impedir el registro/login.
        console.error("[junxef] claimGuest: no se pudo migrar en Postgres", cause);
      }
    }

    const key = `conversations:user:${guestId}`;
    const userKey = `conversations:user:${userId}`;
    const ids = await this.readIds(key);
    const userIds = await this.readIds(userKey);

    // El invitado usa su guestId como sessionId; el registro deja esa misma
    // identidad en session_id (Postgres) y en el índice session-world:*.
    const guestWorld = await this.cache.get(`session-world:${guestId}`);
    if (guestWorld) await this.cache.set(`session-world:${userId}`, guestWorld, HISTORY_TTL_SECONDS);

    const allIds = new Set([...ids, ...migrated.map((row) => row.id)]);
    for (const id of allIds) {
      const stored = await this.cache.get(`conversation:${id}`);
      if (!stored) continue;
      try {
        const conversation = JSON.parse(stored) as {
          userId: string;
          sessionId?: string;
          worldId?: string;
        };
        if (conversation.userId !== guestId) continue;
        conversation.userId = userId;
        conversation.sessionId = userId;
        await this.cache.set(`conversation:${id}`, JSON.stringify(conversation), HISTORY_TTL_SECONDS);
        const worldId = conversation.worldId ?? migrated.find((row) => row.id === id)?.worldId;
        if (worldId) await this.cache.set(`world-owner:${worldId}`, userId, HISTORY_TTL_SECONDS);
      } catch {
        // skip malformed records
      }
    }
    for (const id of allIds) if (!userIds.includes(id)) userIds.push(id);
    await this.cache.set(userKey, JSON.stringify(userIds), HISTORY_TTL_SECONDS);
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
      await this.refreshSessionIndex(session.userId, sessionId, ttl);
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

    // Contador por cuenta, además del límite por IP que aplica RateLimitGuard.
    // No se devuelve error cuando se agota: la respuesta no debe revelar si la
    // cuenta existe ni si el correo fue enviado.
    const attemptsKey = `reset-attempts:${normalized}`;
    const attempts = Number((await this.cache.get(attemptsKey)) ?? 0) + 1;
    await this.cache.set(attemptsKey, String(attempts), RESET_WINDOW_SECONDS);
    const user = await this.findByEmail(normalized);
    const allowed = attempts <= RESET_MAX_PER_ACCOUNT;

    if (user && allowed) {
      await this.cache.set(`reset:${normalized}`, hash, 600);
      // El envío no se espera: así el tiempo de respuesta no depende de SMTP
      // ni de si la cuenta existe. Nunca se escribe una clave reset:* para un
      // email inexistente (permitiría fijar el código de una cuenta futura).
      void this.mailer.sendPasswordReset(normalized, code).catch((cause: unknown) => {
        console.error("[junxef] no se pudo enviar el correo de reset", cause);
      });
    } else {
      await this.cache.set(`reset-request:${normalized}`, hash, 600);
    }

    // Never reveal whether the account exists. The code is only returned with
    // an explicit opt-in; "SMTP not configured" must never imply dev mode.
    const dev = this.config.get<boolean>("auth.devResetCode") === true;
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
    for (const session of await this.listSessions(user.id)) {
      await this.revokeSession(session.id);
    }
    await this.cache.del(`user-sessions:${user.id}`);
  }

  private assertPassword(password: string): void {
    const min = this.config.get<number>("auth.passwordMinLength") ?? 12;
    if (typeof password !== "string" || password.length < min) {
      throw new BadRequestException(`La contraseña debe tener al menos ${min} caracteres`);
    }
  }

  private hashResetCode(email: string, code: string): string {
    return createHash("sha256")
      .update(createHmac("sha256", this.resetSecret).update(`${email}:${code}`).digest())
      .digest("hex");
  }

  private async readIds(key: string): Promise<string[]> {
    const raw = await this.cache.get(key);
    if (!raw) return [];
    try {
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter((id): id is string => typeof id === "string")
        : [];
    } catch {
      return [];
    }
  }

  private async findByEmail(email: string): Promise<User | null> {
    const id = await this.cache.get(`user-email:${email}`);
    return id ? this.findUserById(id) : null;
  }

  private async saveUser(user: User): Promise<void> {
    await this.cache.set(`user:${user.id}`, JSON.stringify(user));
    await this.cache.set(`user-email:${user.email}`, user.id);
  }

  private async refreshSessionIndex(userId: string, sessionId: string, ttl: number): Promise<void> {
    const raw = await this.cache.get(`user-sessions:${userId}`);
    const ids = raw ? (JSON.parse(raw) as string[]) : [];
    if (!ids.includes(sessionId)) ids.push(sessionId);
    await this.cache.set(`user-sessions:${userId}`, JSON.stringify(ids), ttl);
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
