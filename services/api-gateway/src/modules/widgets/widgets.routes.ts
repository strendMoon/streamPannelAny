import type { FastifyPluginAsync } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { authenticate } from "../../middleware/auth.js";
import { emitToUser } from "../../realtime/bus.js";
import * as service from "./widgets.service.js";

const donationAlertsSchema = z
  .object({
    showName: z.boolean().optional(),
    showMessage: z.boolean().optional(),
    showAmount: z.boolean().optional(),
    fontSize: z.number().min(10).max(80).optional(),
    fontColor: z.string().max(32).optional(),
    accentColor: z.string().max(32).optional(),
    width: z.number().min(100).max(2000).optional(),
    height: z.number().min(50).max(2000).optional(),
  })
  .optional();

const updateSchema = z.object({
  donationalerts: donationAlertsSchema,
});

const widgetIdParamSchema = z.object({
  widgetId: z.enum(service.WIDGET_IDS),
});

const embedPatchSchema = z
  .object({
    bgOpacity: z.number().min(0).max(100).optional(),
    fontSize: z.number().min(10).max(120).optional(),
    width: z.number().min(100).max(3840).optional(),
    height: z.number().min(80).max(2160).optional(),
    textAlign: z.enum(["left", "center", "right"]).optional(),
    verticalAlign: z.enum(["top", "middle", "bottom"]).optional(),
    nicknameColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    textColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    showEmojis: z.boolean().optional(),
  })
  .strict();

export const widgetsRoutes: FastifyPluginAsync = async (app) => {
  const a = app.withTypeProvider<ZodTypeProvider>();

  a.get(
    "/settings",
    { schema: { tags: ["widgets"], security: [{ bearerAuth: [] }] }, preHandler: [authenticate] },
    async (request) => ({ ok: true, data: await service.getWidgetSettings(request.user!.id) }),
  );

  a.put(
    "/settings",
    {
      schema: { tags: ["widgets"], security: [{ bearerAuth: [] }], body: updateSchema },
      preHandler: [authenticate],
    },
    async (request) => {
      const data = await service.updateWidgetSettings(request.user!.id, request.body);
      emitToUser(request.user!.id, "widget:settings", data);
      return { ok: true, data };
    },
  );

  a.get(
    "/embed/:widgetId",
    {
      schema: {
        tags: ["widgets"],
        security: [{ bearerAuth: [] }],
        params: widgetIdParamSchema,
      },
      preHandler: [authenticate],
    },
    async (request) => ({
      ok: true,
      data: await service.getWidgetEmbedSettings(request.user!.id, request.params.widgetId),
    }),
  );

  a.put(
    "/embed/:widgetId",
    {
      schema: {
        tags: ["widgets"],
        security: [{ bearerAuth: [] }],
        params: widgetIdParamSchema,
        body: embedPatchSchema,
      },
      preHandler: [authenticate],
    },
    async (request) => {
      const data = await service.updateWidgetEmbedSettings(
        request.user!.id,
        request.params.widgetId,
        request.body,
      );
      const settings = await service.getWidgetSettings(request.user!.id);
      emitToUser(request.user!.id, "widget:settings", settings);
      return { ok: true, data };
    },
  );
};
