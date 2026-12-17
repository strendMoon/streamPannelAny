import type { FastifyPluginAsync } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { authenticate } from "../../middleware/auth.js";
import * as service from "./notifications.service.js";

const idParamSchema = z.object({ id: z.string().min(1) });

export const notificationRoutes: FastifyPluginAsync = async (app) => {
  const a = app.withTypeProvider<ZodTypeProvider>();

  // Список уведомлений текущего пользователя (новые сверху) + счётчик непрочитанных.
  a.get(
    "/",
    { schema: { tags: ["notifications"], security: [{ bearerAuth: [] }] }, preHandler: [authenticate] },
    async (request) => {
      const userId = request.user!.id;
      const [items, unread] = await Promise.all([
        service.listNotifications(userId),
        service.unreadCount(userId),
      ]);
      return { ok: true, data: { items, unread } };
    },
  );

  a.post(
    "/read-all",
    { schema: { tags: ["notifications"], security: [{ bearerAuth: [] }] }, preHandler: [authenticate] },
    async (request) => {
      await service.markAllRead(request.user!.id);
      return { ok: true };
    },
  );

  a.post(
    "/:id/read",
    {
      schema: { tags: ["notifications"], security: [{ bearerAuth: [] }], params: idParamSchema },
      preHandler: [authenticate],
    },
    async (request) => {
      await service.markRead(request.user!.id, request.params.id);
      return { ok: true };
    },
  );
};
