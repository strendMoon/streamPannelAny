import { randomUUID } from "node:crypto";
import Fastify, { type FastifyBaseLogger, type FastifyInstance } from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { logger } from "./lib/logger.js";
import { registerSecurity } from "./plugins/security.js";
import { registerSwagger } from "./plugins/swagger.js";
import { registerErrorHandler } from "./plugins/error-handler.js";
import { authRoutes } from "./modules/auth/auth.routes.js";
import { oauthRoutes } from "./modules/oauth/oauth.routes.js";
import { consentRoutes } from "./modules/consent/consent.routes.js";
import { adminRoutes } from "./modules/admin/admin.routes.js";
import { chatRoutes } from "./modules/chat/chat.routes.js";
import { workshopRoutes } from "./modules/workshop/workshop.routes.js";
import { profileRoutes } from "./modules/profile/profile.routes.js";
import { notificationRoutes } from "./modules/notifications/notifications.routes.js";
import { widgetsRoutes } from "./modules/widgets/widgets.routes.js";
import { liveRoutes } from "./modules/live/live.routes.js";

export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: logger as unknown as FastifyBaseLogger,
    trustProxy: true,
    genReqId: (req) => {
      const existing = req.headers["x-request-id"];
      if (typeof existing === "string" && existing.length > 0) return existing;
      return randomUUID();
    },
  });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  await registerSecurity(app);
  await registerSwagger(app);

  app.get("/health", async () => ({ ok: true, service: "api-gateway", ts: Date.now() }));

  await app.register(authRoutes, { prefix: "/api/auth" });
  await app.register(oauthRoutes, { prefix: "/api/oauth" });
  await app.register(consentRoutes, { prefix: "/api/consent" });
  await app.register(adminRoutes, { prefix: "/api/admin" });
  await app.register(chatRoutes, { prefix: "/api/chat" });
  await app.register(workshopRoutes, { prefix: "/api/workshop" });
  await app.register(profileRoutes, { prefix: "/api/profile" });
  await app.register(notificationRoutes, { prefix: "/api/notifications" });
  await app.register(widgetsRoutes, { prefix: "/api/widgets" });
  await app.register(liveRoutes, { prefix: "/api/live" });

  registerErrorHandler(app);

  return app;
}
