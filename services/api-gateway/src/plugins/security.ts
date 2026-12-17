import type { FastifyInstance } from "fastify";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import { getEnv } from "../config/env.js";

/**
 * Базовая безопасность на уровне HTTP.
 *
 * CSRF-стратегия:
 * - Refresh-токен — в HttpOnly cookie с `SameSite=Strict`, поэтому CSRF
 *   на /auth/refresh закрыт самим браузером;
 * - OAuth — защита одноразовым `state` в Redis (см. modules/oauth);
 * - API авторизуется через `Authorization: Bearer` (не cookie), что не
 *   подвержено классическому CSRF.
 */
export async function registerSecurity(app: FastifyInstance): Promise<void> {
  const env = getEnv();

  await app.register(cookie);

  await app.register(cors, {
    origin: env.CORS_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean),
    credentials: true,
  });

  await app.register(helmet, {
    // CSP для виджетов настраивается отдельно (там нужны inline-стили OBS)
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: "cross-origin" },
  });

  // Общий лимит (in-memory для dev; в проде переключите на Redis-стор).
  // Строгий лимит именно на вход — отдельный Redis-лимитер в auth.service.
  await app.register(rateLimit, {
    max: env.RATE_LIMIT_MAX,
    timeWindow: env.RATE_LIMIT_WINDOW_MS,
    errorResponseBuilder: () => ({
      ok: false,
      error: { code: "RATE_LIMITED", message: "Слишком много запросов, попробуйте позже" },
    }),
  });
}
