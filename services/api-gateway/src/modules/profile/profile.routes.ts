import type { FastifyPluginAsync } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { authenticate } from "../../middleware/auth.js";
import { wireToPrisma } from "../../lib/provider-map.js";
import * as service from "./profile.service.js";

const providerParamSchema = z.object({ provider: z.enum(["vk_live", "youtube", "twitch", "donationalerts", "kick"]) });

export const profileRoutes: FastifyPluginAsync = async (app) => {
  const a = app.withTypeProvider<ZodTypeProvider>();

  a.get(
    "/",
    { schema: { tags: ["profile"], security: [{ bearerAuth: [] }] }, preHandler: [authenticate] },
    async (request) => ({ ok: true, data: await service.getProfile(request.user!.id) }),
  );

  a.post(
    "/refresh-data",
    { schema: { tags: ["profile"], security: [{ bearerAuth: [] }] }, preHandler: [authenticate] },
    async (request) => ({ ok: true, data: await service.refreshPlatformData(request.user!.id) }),
  );

  a.post(
    "/reissue-token",
    { schema: { tags: ["profile"], security: [{ bearerAuth: [] }] }, preHandler: [authenticate] },
    async (request) => ({ ok: true, data: await service.reissueToken(request.user!.id) }),
  );

  a.delete(
    "/oauth/:provider",
    { schema: { tags: ["profile"], security: [{ bearerAuth: [] }], params: providerParamSchema }, preHandler: [authenticate] },
    async (request) => {
      await service.unlinkProvider(request.user!.id, wireToPrisma(request.params.provider));
      return { ok: true };
    },
  );

  a.delete(
    "/",
    { schema: { tags: ["profile"], security: [{ bearerAuth: [] }] }, preHandler: [authenticate] },
    async (request) => {
      await service.deleteAccount(request.user!.id);
      return { ok: true };
    },
  );
};
