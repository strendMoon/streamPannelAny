import type { FastifyPluginAsync } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { authenticate } from "../../middleware/auth.js";
import { sendChatSchema, chatSendResultSchema, moderateChatSchema } from "./chat.schemas.js";
import { sendChatMessage, moderateChat } from "./chat.service.js";

export const chatRoutes: FastifyPluginAsync = async (app) => {
  const a = app.withTypeProvider<ZodTypeProvider>();

  a.post(
    "/send",
    {
      schema: {
        tags: ["chat"],
        security: [{ bearerAuth: [] }],
        body: sendChatSchema,
        response: { 200: chatSendResultSchema },
      },
      preHandler: [authenticate],
    },
    async (request) => sendChatMessage(request.user!.id, request.body.message, request.body.providers),
  );

  // Модерация чата: таймаут/бан/разбан на конкретной платформе
  a.post(
    "/moderate",
    {
      schema: {
        tags: ["chat"],
        security: [{ bearerAuth: [] }],
        body: moderateChatSchema,
        response: { 200: chatSendResultSchema },
      },
      preHandler: [authenticate],
    },
    async (request) => moderateChat(request.user!.id, request.body),
  );
};
