import type { FastifyPluginAsync, FastifyReply } from "fastify";
import { ZodError } from "zod";
import { AppError } from "../../lib/errors.js";
import { REFRESH_COOKIE, setRefreshCookie, clearRefreshCookie } from "../../lib/cookies.js";
import { loginSchema, registerSchema, changePasswordSchema } from "./auth.schemas.js";
import { login, register, refresh, logout, changePassword } from "./auth.service.js";
import { authenticate } from "../../middleware/auth.js";
import { toPublicUser } from "../../lib/user-presenter.js";

function handleAuthError(err: unknown, reply: FastifyReply): FastifyReply {
  if (err instanceof AppError) {
    return reply.code(err.statusCode).send({
      ok: false,
      error: { code: err.code, message: err.message, ...err.payload },
    });
  }
  if (err instanceof ZodError) {
    return reply.code(400).send({
      ok: false,
      error: { code: "VALIDATION_ERROR", message: err.issues[0]?.message ?? "Ошибка валидации" },
    });
  }
  throw err;
}

export const authRoutes: FastifyPluginAsync = async (app) => {
  app.post("/login", async (request, reply) => {
    try {
      const body = loginSchema.parse(request.body);
      const result = await login({
        login: body.login,
        password: body.password,
        ip: request.ip,
        userAgent: request.headers["user-agent"] ?? "",
      });
      setRefreshCookie(reply, result.refreshToken);
      return { ok: true, data: { accessToken: result.accessToken, user: result.user } };
    } catch (err) {
      return handleAuthError(err, reply);
    }
  });

  app.post("/register", async (request, reply) => {
    try {
      const body = registerSchema.parse(request.body);
      const result = await register({
        login: body.login,
        password: body.password,
        nickname: body.nickname,
        ip: request.ip,
        userAgent: request.headers["user-agent"] ?? "",
        privacyPolicyVersion: body.privacyPolicyVersion,
      });
      setRefreshCookie(reply, result.refreshToken);
      return reply.code(201).send({
        ok: true,
        data: { accessToken: result.accessToken, user: result.user },
      });
    } catch (err) {
      return handleAuthError(err, reply);
    }
  });

  app.post("/refresh", async (request, reply) => {
    const cookieToken = request.cookies[REFRESH_COOKIE];
    const bodyToken = (request.body as { refreshToken?: string } | null)?.refreshToken;
    const token = cookieToken ?? bodyToken;
    if (!token) {
      // Нет refresh-токена — это состояние «гость», а не ошибка.
      // Возвращаем 200, чтобы браузер не логировал 401 в консоли при загрузке.
      return { ok: true, data: { accessToken: null, user: null } };
    }

    try {
      const result = await refresh(token);
      return { ok: true, data: { accessToken: result.accessToken, user: result.user } };
    } catch (err) {
      return handleAuthError(err, reply);
    }
  });

  app.post("/logout", async (request, reply) => {
    const cookieToken = request.cookies[REFRESH_COOKIE];
    const bodyToken = (request.body as { refreshToken?: string } | null)?.refreshToken;
    const token = cookieToken ?? bodyToken;

    if (token) {
      await logout(token);
    }
    clearRefreshCookie(reply);
    return { ok: true };
  });

  app.get("/me", { preHandler: [authenticate] }, async (request) => {
    return { ok: true, data: { user: toPublicUser(request.user!) } };
  });

  app.post("/change-password", { preHandler: [authenticate] }, async (request, reply) => {
    try {
      const body = changePasswordSchema.parse(request.body);
      await changePassword(request.user!.id, body);
      return { ok: true };
    } catch (err) {
      return handleAuthError(err, reply);
    }
  });
};
