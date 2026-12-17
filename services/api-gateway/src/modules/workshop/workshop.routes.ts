import type { FastifyPluginAsync } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { authenticate } from "../../middleware/auth.js";
import { getLayoutResponseSchema, putLayoutBodySchema } from "./workshop.schemas.js";
import { getLayout, updateLayout, resetLayout } from "./workshop.service.js";

/** «Мастерская»: чтение/запись раскладки модулей своего дашборда. */
export const workshopRoutes: FastifyPluginAsync = async (app) => {
  const a = app.withTypeProvider<ZodTypeProvider>();

  a.get(
    "/layout",
    {
      schema: {
        tags: ["workshop"],
        security: [{ bearerAuth: [] }],
        response: { 200: getLayoutResponseSchema },
      },
      preHandler: [authenticate],
    },
    async (request) => ({ layout: await getLayout(request.user!.id) }),
  );

  a.put(
    "/layout",
    {
      schema: {
        tags: ["workshop"],
        security: [{ bearerAuth: [] }],
        body: putLayoutBodySchema,
        response: { 200: getLayoutResponseSchema },
      },
      preHandler: [authenticate],
    },
    async (request) => ({ layout: await updateLayout(request.user!.id, request.body.layout) }),
  );

  a.post(
    "/layout/reset",
    {
      schema: { tags: ["workshop"], security: [{ bearerAuth: [] }], response: { 200: getLayoutResponseSchema } },
      preHandler: [authenticate],
    },
    async (request) => ({ layout: await resetLayout(request.user!.id) }),
  );
};
