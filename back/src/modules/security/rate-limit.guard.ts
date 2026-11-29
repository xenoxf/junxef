import { CanActivate, ExecutionContext, HttpException, HttpStatus, Inject, Injectable, Optional } from "@nestjs/common";
import { GUEST_COOKIE, SESSION_COOKIE } from "@junxef/shared";
import { CACHE_PORT, type CachePort } from "../../domain/ports";
import { AuthService } from "../auth/auth.service";

const AUTH_PATHS = new Set([
  "/auth/login",
  "/auth/register",
  "/auth/password-reset/request",
  "/auth/password-reset/confirm",
  "/api/v1/auth/login",
  "/api/v1/auth/register",
  "/api/v1/auth/password-reset/request",
  "/api/v1/auth/password-reset/confirm",
]);

/**
 * El backend se publica directamente en :3001, así que por defecto NO se
 * confía en X-Forwarded-For. nginx debe activar explícitamente TRUST_PROXY=1.
 * main.ts usa esta misma función para configurar `trust proxy` de Express.
 */
export const isTrustProxyEnabled = (): boolean => {
  const value = process.env.TRUST_PROXY?.trim().toLowerCase();
  return value === "1" || value === "true" || value === "yes";
};

interface LimitedRequest {
  path?: string;
  originalUrl?: string;
  ip?: string;
  socket?: { remoteAddress?: string };
  headers?: Record<string, string | string[] | undefined>;
  cookies?: Record<string, string>;
  authOwnerId?: string;
}

/** Normaliza IPv4, IPv4 mapeado en IPv6 y direcciones con puerto. */
function normalizeIp(value: string | undefined): string | null {
  if (!value) return null;
  let ip = value.trim();
  if (!ip) return null;
  if (ip.startsWith("[")) {
    const end = ip.indexOf("]");
    ip = end > 1 ? ip.slice(1, end) : ip.slice(1);
  } else {
    const firstColon = ip.indexOf(":");
    const lastColon = ip.lastIndexOf(":");
    // Solo `IPv4:puerto`: un IPv6 sin corchetes termina en grupos numéricos.
    if (firstColon > 0 && firstColon === lastColon && /^\d+$/.test(ip.slice(lastColon + 1))) {
      ip = ip.slice(0, lastColon);
    }
  }
  if (ip.toLowerCase().startsWith("::ffff:")) ip = ip.slice(7);
  return ip || null;
}

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    @Inject(CACHE_PORT) private readonly cache: CachePort,
    //Este guard corre antes que AuthGuard, así que resuelve la identidad de
    // las cookies validadas para que el bucket por usuario exista en producción.
    @Optional() private readonly auth?: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<LimitedRequest>();

    const path = (request.path ?? request.originalUrl ?? "").split("?")[0] ?? "";
    const isAuth = AUTH_PATHS.has(path);
    const windowMs = isAuth ? 15 * 60_000 : 60_000;
    const max = isAuth ? 10 : 120;
    const window = Math.floor(Date.now() / windowMs);
    const ttl = Math.ceil(windowMs / 1000) * 2;

    const identities = [this.clientIp(request, isTrustProxyEnabled())];
    // Un atacante con botnet puede rotar IPs, pero no la cuenta: ambos
    // buckets se cuentan y cualquiera que se agote bloquea la petición.
    const owner = request.authOwnerId ?? (await this.resolveOwner(request));
    if (owner) identities.push(`user:${owner}`);

    let limited = false;
    for (const identity of identities) {
      const key = `ratelimit:${isAuth ? "auth" : "api"}:${identity}:${window}`;
      const previous = Number((await this.cache.get(key)) ?? 0);
      const current = (Number.isFinite(previous) ? previous : 0) + 1;
      await this.cache.set(key, String(current), ttl);
      if (current > max) limited = true;
    }

    if (limited) {
      throw new HttpException("RATE_LIMITED", HttpStatus.TOO_MANY_REQUESTS);
    }
    return true;
  }

  /** Solo identidades validadas por AuthService: una cookie falsa no cuenta. */
  private async resolveOwner(request: LimitedRequest): Promise<string | null> {
    if (!this.auth) return null;
    try {
      const sessionId = request.cookies?.[SESSION_COOKIE];
      if (sessionId) {
        const session = await this.auth.validateSession(sessionId);
        if (session) return session.userId;
      }
      const guestId = request.cookies?.[GUEST_COOKIE];
      if (guestId && (await this.auth.validateGuest(guestId))) return guestId;
    } catch {
      // Si la sesión no se puede validar, el guard de autenticación decidirá.
    }
    return null;
  }

  private clientIp(request: LimitedRequest, trustProxy: boolean): string {
    const socketIp = normalizeIp(request.socket?.remoteAddress);
    if (trustProxy) {
      const header = request.headers?.["x-forwarded-for"];
      const rawHeader = Array.isArray(header) ? header.at(-1) : header;
      // Con un solo proxy de confianza, el último hop es el que añadió nginx.
      const forwarded = normalizeIp(rawHeader?.split(",").at(-1));
      if (forwarded) return forwarded;
    }
    // Sin proxy de confianza XFF es falsificable: solo cuenta el socket.
    // req.ip es equivalente al socket mientras Express no confíe en proxies.
    return socketIp ?? normalizeIp(request.ip) ?? "anonymous";
  }
}
