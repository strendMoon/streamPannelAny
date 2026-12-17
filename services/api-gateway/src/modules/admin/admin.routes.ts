import type { FastifyPluginAsync } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { authenticate, requireSuperadmin } from "../../middleware/auth.js";
import { adminRateLimit } from "../../middleware/admin-rate-limit.js";
import { broadcastToAll } from "../notifications/notifications.service.js";
import * as s from "./admin.schemas.js";
import * as service from "./admin.service.js";

/**
 * Админ-маршруты (только SUPERADMIN).
 * Все мутирующие действия пишутся в AuditLog; поверх auth — строгий rate-limit.
 */
export const adminRoutes: FastifyPluginAsync = async (app) => {
  const a = app.withTypeProvider<ZodTypeProvider>();
  const auth = [authenticate, requireSuperadmin, adminRateLimit];

  // --- Статистика ---------------------------------------------------------
  a.get(
    "/stats",
    {
      schema: { tags: ["admin"], security: [{ bearerAuth: [] }], response: { 200: s.statsResponseSchema } },
      preHandler: auth,
    },
    async () => service.getStats(),
  );

  // --- Пользователи -------------------------------------------------------
  a.get(
    "/users",
    {
      schema: {
        tags: ["admin"],
        security: [{ bearerAuth: [] }],
        querystring: s.listUsersQuerySchema,
        response: { 200: s.adminUserListResponseSchema },
      },
      preHandler: auth,
    },
    async (request) => service.listUsers(request.query),
  );

  a.post(
    "/users/:id/ban",
    {
      schema: {
        tags: ["admin"],
        security: [{ bearerAuth: [] }],
        params: s.idParamsSchema,
        body: s.banUserBodySchema,
        response: { 200: s.adminUserSchema },
      },
      preHandler: auth,
    },
    async (request) => service.banUser(request.user!, request.params.id, request.body, request.ip),
  );

  a.post(
    "/users/:id/unban",
    {
      schema: {
        tags: ["admin"],
        security: [{ bearerAuth: [] }],
        params: s.idParamsSchema,
        response: { 200: s.adminUserSchema },
      },
      preHandler: auth,
    },
    async (request) => service.unbanUser(request.user!, request.params.id, request.ip),
  );

  a.patch(
    "/users/:id",
    {
      schema: {
        tags: ["admin"],
        security: [{ bearerAuth: [] }],
        params: s.idParamsSchema,
        body: s.updateUserBodySchema,
        response: { 200: s.adminUserSchema },
      },
      preHandler: auth,
    },
    async (request) => service.updateUser(request.user!, request.params.id, request.body, request.ip),
  );

  a.post(
    "/users/:id/reissue-token",
    {
      schema: {
        tags: ["admin"],
        security: [{ bearerAuth: [] }],
        params: s.idParamsSchema,
        response: { 200: s.reissueTokenResponseSchema },
      },
      preHandler: auth,
    },
    async (request) => service.reissueObsToken(request.user!, request.params.id, request.ip),
  );

  a.delete(
    "/users/:id",
    {
      schema: {
        tags: ["admin"],
        security: [{ bearerAuth: [] }],
        params: s.idParamsSchema,
        response: { 200: s.okResponseSchema },
      },
      preHandler: auth,
    },
    async (request) => service.deleteUser(request.user!, request.params.id, request.ip),
  );

  // --- Свой профиль -------------------------------------------------------
  a.post(
    "/profile/password",
    {
      schema: {
        tags: ["admin"],
        security: [{ bearerAuth: [] }],
        body: s.changeOwnPasswordBodySchema,
        response: { 200: s.okResponseSchema },
      },
      preHandler: auth,
    },
    async (request) => service.changeOwnPassword(request.user!, request.body, request.ip),
  );

  // --- Мониторинг ошибок --------------------------------------------------
  a.get(
    "/errors",
    {
      schema: {
        tags: ["admin"],
        security: [{ bearerAuth: [] }],
        querystring: s.listErrorsQuerySchema,
        response: { 200: s.errorListResponseSchema },
      },
      preHandler: auth,
    },
    async (request) => service.listErrors(request.query),
  );

  a.get(
    "/errors/:id",
    {
      schema: {
        tags: ["admin"],
        security: [{ bearerAuth: [] }],
        params: s.idParamsSchema,
        response: { 200: s.errorDetailSchema },
      },
      preHandler: auth,
    },
    async (request) => service.getErrorDetail(request.params.id),
  );

  a.patch(
    "/errors/:id/resolve",
    {
      schema: {
        tags: ["admin"],
        security: [{ bearerAuth: [] }],
        params: s.idParamsSchema,
        response: { 200: s.errorDetailSchema },
      },
      preHandler: auth,
    },
    async (request) => service.resolveError(request.params.id, request.user!.id, request.ip),
  );

  a.post(
    "/errors/cleanup",
    {
      schema: {
        tags: ["admin"],
        security: [{ bearerAuth: [] }],
        response: { 200: s.cleanupResponseSchema },
      },
      preHandler: auth,
    },
    async (request) => service.cleanupErrors(request.user!.id, request.ip),
  );

  // --- Аудит --------------------------------------------------------------
  a.get(
    "/audit",
    {
      schema: {
        tags: ["admin"],
        security: [{ bearerAuth: [] }],
        querystring: s.listAuditQuerySchema,
        response: { 200: s.auditListResponseSchema },
      },
      preHandler: auth,
    },
    async (request) => service.listAuditLogs(request.query),
  );

  // --- Оповещения (broadcast) --------------------------------------------
  a.post(
    "/notifications/broadcast",
    {
      schema: {
        tags: ["admin"],
        security: [{ bearerAuth: [] }],
        body: z.object({
          title: z.string().min(1).max(200),
          message: z.string().max(2000).optional(),
          level: z.enum(["info", "success", "warning", "error"]).default("info"),
          type: z.string().max(50).default("broadcast"),
        }),
        response: { 200: z.object({ delivered: z.number(), online: z.number() }) },
      },
      preHandler: auth,
    },
    async (request) => broadcastToAll(request.body),
  );
};
