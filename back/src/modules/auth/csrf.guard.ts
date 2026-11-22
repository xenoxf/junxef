import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from "@nestjs/common";
import type { Request } from "express";
import { CSRF_COOKIE, SESSION_COOKIE } from "@junxef/shared";

@Injectable()
export class CsrfGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return true;
    // Unauthenticated requests do not use cookies, so CSRF does not apply.
    if (!request.cookies?.[SESSION_COOKIE]) return true;
    const cookie = request.cookies?.[CSRF_COOKIE];
    const header = request.header("x-csrf-token");
    if (!cookie || !header || cookie !== header) {
      throw new ForbiddenException("CSRF_TOKEN_INVALID");
    }
    return true;
  }
}
