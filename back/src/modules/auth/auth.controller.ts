import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Post,
  Req,
  Res,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { randomBytes } from "node:crypto";
import type { Response } from "express";
import { z } from "zod";
import { CSRF_COOKIE, GUEST_COOKIE, SESSION_COOKIE, type UserSession } from "@junxef/shared";
import { AuthService } from "./auth.service";
import { Public } from "./public.decorator";
import type { AuthenticatedRequest } from "./auth.guard";

const RegisterSchema = z.object({
  email: z.email().max(200),
  password: z.string().min(8).max(200),
  name: z.string().max(80).optional(),
});
const LoginSchema = z.object({ email: z.email().max(200), password: z.string().min(1).max(200) });
const ResetRequestSchema = z.object({ email: z.email().max(200) });
const ResetConfirmSchema = z.object({
  email: z.email().max(200),
  code: z.string().regex(/^\d{6}$/),
  newPassword: z.string().min(8).max(200),
});

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new BadRequestException(
      result.error.issues.map((issue) => `${issue.path.join(".") || "root"}: ${issue.message}`).join("; "),
    );
  }
  return result.data;
}

@Controller("auth")
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService,
  ) {}

  @Public()
  @Post("guest")
  async guest(@Res({ passthrough: true }) response: Response): Promise<{ guestId: string }> {
    const session = await this.auth.createGuest();
    const secure = this.config.get<boolean>("auth.cookieSecure") ?? false;
    const maxAge = new Date(session.expiresAt).getTime() - Date.now();
    response.cookie(GUEST_COOKIE, session.id, { httpOnly: true, sameSite: "lax", secure, maxAge, path: "/" });
    response.cookie(CSRF_COOKIE, randomBytes(24).toString("hex"), { httpOnly: false, sameSite: "lax", secure, maxAge, path: "/" });
    return { guestId: session.id };
  }

  @Public()
  @Post("register")
  async register(
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const input = parse(RegisterSchema, body);
    const guestId = request.cookies?.[GUEST_COOKIE];
    const result = await this.auth.register(input.email, input.password, input.name, guestId);
    this.setCookies(response, result.session);
    response.clearCookie(GUEST_COOKIE, { path: "/" });
    return { user: result.user };
  }

  @Public()
  @Post("login")
  async login(
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const input = parse(LoginSchema, body);
    const guestId = request.cookies?.[GUEST_COOKIE];
    const result = await this.auth.login(input.email, input.password, guestId);
    this.setCookies(response, result.session);
    response.clearCookie(GUEST_COOKIE, { path: "/" });
    return { user: result.user };
  }

  @Post("logout")
  async logout(
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    if (request.authSessionId) await this.auth.revokeSession(request.authSessionId);
    response.clearCookie(SESSION_COOKIE, { path: "/" });
    response.clearCookie(GUEST_COOKIE, { path: "/" });
    response.clearCookie(CSRF_COOKIE, { path: "/" });
    return { ok: true };
  }

  @Get("me")
  me(@Req() request: AuthenticatedRequest) {
    return { user: request.authUser ?? null };
  }

  @Get("sessions")
  async sessions(@Req() request: AuthenticatedRequest) {
    if (!request.authUser) return { sessions: [] };
    return { sessions: await this.auth.listSessions(request.authUser.id) };
  }

  @Delete("sessions/:id")
  async revoke(
    @Param("id") id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    if (!request.authUser) throw new ForbiddenException("Inicia sesión para gestionar tus sesiones");
    const sessions = await this.auth.listSessions(request.authUser.id);
    if (!sessions.some((session) => session.id === id)) {
      throw new ForbiddenException("No puedes cerrar esa sesión");
    }
    await this.auth.revokeSession(id);
    return { ok: true };
  }

  @Public()
  @Post("password-reset/request")
  async requestReset(@Body() body: unknown) {
    const input = parse(ResetRequestSchema, body);
    return this.auth.requestPasswordReset(input.email);
  }

  @Public()
  @Post("password-reset/confirm")
  async confirmReset(@Body() body: unknown) {
    const input = parse(ResetConfirmSchema, body);
    await this.auth.resetPassword(input.email, input.code, input.newPassword);
    return { ok: true };
  }

  private setCookies(response: Response, session: UserSession): void {
    const secure = this.config.get<boolean>("auth.cookieSecure") ?? false;
    const maxAge = new Date(session.expiresAt).getTime() - Date.now();
    response.cookie(SESSION_COOKIE, session.id, {
      httpOnly: true,
      sameSite: "lax",
      secure,
      maxAge,
      path: "/",
    });
    response.cookie(CSRF_COOKIE, randomBytes(24).toString("hex"), {
      httpOnly: false,
      sameSite: "lax",
      secure,
      maxAge,
      path: "/",
    });
  }
}
