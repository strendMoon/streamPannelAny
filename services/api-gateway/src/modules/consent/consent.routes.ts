import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { tryAuthenticate } from "../../middleware/auth.js";

const consentSchema = z.object({
  consentType: z.enum(["PRIVACY_POLICY", "COOKIES"]),
  documentVersion: z.string().trim().min(1).max(64),
});

/**
 * Публичный эндпоинт фиксации согласий (152-ФЗ).
 * - PRIVACY_POLICY — требует авторизации (согласие привязывается к аккаунту);
 * - COOKIES — допускается анонимно (userId = null).
 * IP и User-Agent берутся с сервера (не из тела запроса) — для юридической
 * достоверности фиксации.
 */
export const consentRoutes: FastifyPluginAsync = async (app) => {
  app.post("/", { preHandler: [tryAuthenticate] }, async (request, reply) => {
    const body = consentSchema.parse(request.body);
    const ip = request.ip;
    const userAgent = request.headers["user-agent"] ?? "";
    const userId = request.user?.id ?? null;

    if (body.consentType === "PRIVACY_POLICY" && !userId) {
      return reply.code(401).send({
        ok: false,
        error: { code: "AUTH_REQUIRED", message: "Для согласия на обработку ПДн требуется авторизация" },
      });
    }

    await prisma.userConsentLog.create({
      data: {
        userId,
        consentType: body.consentType,
        documentVersion: body.documentVersion,
        ipAddress: ip,
        userAgent,
      },
    });

    if (userId && body.consentType === "PRIVACY_POLICY") {
      await prisma.user.update({
        where: { id: userId },
        data: { privacyAcceptedAt: new Date(), privacyPolicyVersion: body.documentVersion },
      });
    }

    return { ok: true };
  });
};
