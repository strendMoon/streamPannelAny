import type { FastifyReply, FastifyRequest } from "fastify";
import { getEnv } from "../config/env.js";
import { checkRateLimit } from "../lib/rate-limit.js";

/**
 * Строгий лимит на админ-эндпоинты (поверх authenticate + requireSuperadmin).
 * Ключ — по пользователю, чтобы лимит был честным при нескольких инстансах.
 */
export async function adminRateLimit(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const env = getEnv();
  const key = `admin:${request.user?.id ?? request.ip}`;
  const rl = await checkRateLimit(key, env.ADMIN_RATE_LIMIT_MAX, env.ADMIN_RATE_LIMIT_WINDOW_MS);

  if (!rl.allowed) {
    void reply.code(429).send({
      ok: false,
      error: {
        code: "RATE_LIMITED",
        message: "Слишком много запросов к админке",
        retryAfterSec: rl.retryAfterSec,
      },
    });
  }
}
