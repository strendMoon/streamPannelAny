import type { FastifyPluginAsync } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { authenticate } from "../../middleware/auth.js";
import * as service from "./live.service.js";

const targetPatchSchema = z
  .object({
    streamKey: z.string().max(500).optional(),
    rtmpUrl: z.string().max(500).optional(),
    enabled: z.boolean().optional(),
  })
  .strict();

const updateRestreamSchema = z
  .object({
    targets: z
      .object({
        twitch: targetPatchSchema.optional(),
        youtube: targetPatchSchema.optional(),
        kick: targetPatchSchema.optional(),
        vk_live: targetPatchSchema.optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

export const liveRoutes: FastifyPluginAsync = async (app) => {
  const a = app.withTypeProvider<ZodTypeProvider>();

  a.get(
    "/",
    { schema: { tags: ["live"], security: [{ bearerAuth: [] }] }, preHandler: [authenticate] },
    async (request) => ({ ok: true, data: await service.getLiveOverview(request.user!.id) }),
  );

  a.get(
    "/public/:obsToken",
    {
      schema: {
        tags: ["live"],
        params: z.object({ obsToken: z.string().min(1).max(200) }),
      },
    },
    async (request) => ({ ok: true, data: await service.getLiveOverviewByToken(request.params.obsToken) }),
  );

  a.post(
    "/refresh",
    { schema: { tags: ["live"], security: [{ bearerAuth: [] }] }, preHandler: [authenticate] },
    async (request) => ({ ok: true, data: await service.refreshLiveOverview(request.user!.id) }),
  );

  a.put(
    "/restream",
    {
      schema: { tags: ["live"], security: [{ bearerAuth: [] }], body: updateRestreamSchema },
      preHandler: [authenticate],
    },
    async (request) => ({ ok: true, data: await service.updateRestreamSettings(request.user!.id, request.body) }),
  );
};
