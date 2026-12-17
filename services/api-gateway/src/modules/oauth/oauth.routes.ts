import type { FastifyPluginAsync } from "fastify";
import type { OAuthProvider } from "@prisma/client";
import { AppError } from "../../lib/errors.js";
import { setRefreshCookie } from "../../lib/cookies.js";
import { authenticate, tryAuthenticate } from "../../middleware/auth.js";
import { getEnv } from "../../config/env.js";
import { buildAuthorizeUrl, handleCallback, safeRedirect } from "./oauth.service.js";
import { logger } from "../../lib/logger.js";

const PROVIDER_PARAMS: Record<string, OAuthProvider> = {
  vk: "VK_LIVE",
  vklive: "VK_LIVE",
  vk_live: "VK_LIVE",
  youtube: "YOUTUBE",
  twitch: "TWITCH",
  donationalerts: "DONATIONALERTS",
  da: "DONATIONALERTS",
  kick: "KICK",
};

function oauthErrorRedirect(message: string): string {
  return `${getEnv().FRONTEND_URL}/oauth/error?error=${encodeURIComponent(message)}`;
}

export const oauthRoutes: FastifyPluginAsync = async (app) => {
  // Старт OAuth: /api/oauth/:provider/authorize?link=1&redirect=...
  app.get("/:provider/authorize", { preHandler: [tryAuthenticate] }, async (request, reply) => {
    const { provider: param } = request.params as { provider: string };
    const provider = PROVIDER_PARAMS[param.toLowerCase()];
    if (!provider) {
      return reply.code(404).send({ ok: false, error: { code: "UNKNOWN_PROVIDER", message: "Неизвестный провайдер" } });
    }

    const query = request.query as { link?: string; redirect?: string };
    const purpose = query.link === "1" ? "link" : "login";

    // Привязка аккаунта требует активной сессии
    if (purpose === "link" && !request.user) {
      return reply.code(401).send({
        ok: false,
        error: { code: "AUTH_REQUIRED", message: "Для привязки аккаунта войдите в систему" },
      });
    }

    const redirectTo = safeRedirect(query.redirect);
    const { url } = await buildAuthorizeUrl(provider, {
      purpose,
      userId: request.user?.id,
      redirectTo,
    });

    return reply.redirect(url);
  });

  // Привязка аккаунта к текущему профилю (возвращает URL для редиректа)
  app.post("/:provider/link", { preHandler: [authenticate] }, async (request, reply) => {
    const { provider: param } = request.params as { provider: string };
    const provider = PROVIDER_PARAMS[param.toLowerCase()];
    if (!provider) {
      return reply.code(404).send({ ok: false, error: { code: "UNKNOWN_PROVIDER", message: "Неизвестный провайдер" } });
    }

    const body = (request.body ?? {}) as { redirect?: string };
    const redirectTo = safeRedirect(body.redirect);
    const { url } = await buildAuthorizeUrl(provider, {
      purpose: "link",
      userId: request.user!.id,
      redirectTo,
    });

    return { ok: true, data: { url } };
  });

  // Колбэк OAuth: /api/oauth/:provider/callback?code=...&state=...
  app.get("/:provider/callback", async (request, reply) => {
    const { provider: param } = request.params as { provider: string };
    const provider = PROVIDER_PARAMS[param.toLowerCase()];
    if (!provider) {
      return reply.code(404).send({ ok: false, error: { code: "UNKNOWN_PROVIDER", message: "Неизвестный провайдер" } });
    }

    const query = request.query as { code?: string; state?: string; error?: string };

    if (query.error) {
      return reply.redirect(oauthErrorRedirect(`Отказ провайдера: ${query.error}`));
    }
    if (!query.code || !query.state) {
      return reply.code(400).send({ ok: false, error: { code: "MISSING_PARAMS", message: "Отсутствуют code/state" } });
    }

    try {
      const result = await handleCallback(
        provider,
        query.code,
        query.state,
        request.ip,
        request.headers["user-agent"] ?? "",
      );

      setRefreshCookie(reply, result.refreshToken);

      const redirectUrl = new URL(result.redirectTo);
      redirectUrl.searchParams.set("oauth", "success");
      redirectUrl.searchParams.set("is_new", result.isNewUser ? "1" : "0");
      return reply.redirect(redirectUrl.toString());
    } catch (err) {
      const e = err as { code?: string; message?: string; payload?: unknown };
      logger.warn(
        { provider, code: e.code, err: e.message ?? String(err), payload: e.payload },
        "OAuth callback failed",
      );
      // Любая ошибка (включая непредвиденную) → дружелюбная страница, а не 500
      const message =
        err instanceof AppError
          ? `${err.message} (${err.code})`
          : err instanceof Error
            ? err.message
            : "Неизвестная ошибка авторизации";
      return reply.redirect(oauthErrorRedirect(message));
    }
  });
};
