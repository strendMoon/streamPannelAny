import type { FastifyInstance } from "fastify";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import { jsonSchemaTransform } from "fastify-type-provider-zod";
import { getEnv } from "../config/env.js";

/**
 * Swagger UI + OpenAPI. Доступность управляется `ENABLE_SWAGGER`.
 * Zod-схемы маршрутов автоматически конвертируются в OpenAPI через
 * `jsonSchemaTransform` (fastify-type-provider-zod).
 */
export async function registerSwagger(app: FastifyInstance): Promise<void> {
  const env = getEnv();
  if (!env.ENABLE_SWAGGER) return;

  await app.register(swagger, {
    openapi: {
      info: {
        title: "StreamPanel API",
        description: "API дашборда для стримеров. Для защищённых роутов используйте кнопку Authorize.",
        version: "1.0.0",
      },
      components: {
        securitySchemes: {
          bearerAuth: {
            type: "http",
            scheme: "bearer",
            bearerFormat: "JWT",
            description: "Access Token из POST /api/auth/login (логин Admin или Streamer)",
          },
        },
      },
      tags: [
        { name: "auth", description: "Аутентификация и профиль" },
        { name: "oauth", description: "Вход/привязка через внешние платформы" },
        { name: "consent", description: "Согласия (152-ФЗ)" },
        { name: "chat", description: "Отправка сообщений в чаты" },
        { name: "workshop", description: "«Мастерская»: раскладка модулей дашборда" },
        { name: "profile", description: "Профиль: платформы, OBS-ссылки, аккаунт" },
        { name: "admin", description: "Администрирование (только SUPERADMIN)" },
      ],
    },
    transform: jsonSchemaTransform,
  });

  await app.register(swaggerUi, {
    routePrefix: "/api/docs",
    uiConfig: {
      docExpansion: "list",
      deepLinking: true,
      persistAuthorization: true,
    },
    staticCSP: true,
  });
}
