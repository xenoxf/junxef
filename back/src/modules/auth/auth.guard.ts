import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import { GUEST_COOKIE, SESSION_COOKIE } from "@junxef/shared";
import { AuthService } from "./auth.service";
import { IS_PUBLIC_KEY } from "./public.decorator";

export interface AuthenticatedRequest extends Request {
  /** Present only for signed-in users. */
  authUser?: { id: string; email: string; name?: string };
  /** User id or guest id. Use this for ownership checks. */
  authOwnerId?: string;
  authSessionId?: string;
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const sessionId = request.cookies?.[SESSION_COOKIE];

    if (sessionId) {
      const session = await this.auth.validateSession(sessionId);
      const user = session ? await this.auth.findUserById(session.userId) : null;
      if (session && user) {
        request.authUser = { id: user.id, email: user.email, name: user.name };
        request.authOwnerId = user.id;
        request.authSessionId = session.id;
        return true;
      }
    }

    const guestId = request.cookies?.[GUEST_COOKIE];
    if (guestId && (await this.auth.validateGuest(guestId))) {
      request.authOwnerId = guestId;
      return true;
    }

    throw new UnauthorizedException("Necesitas una sesión para continuar");
  }
}
