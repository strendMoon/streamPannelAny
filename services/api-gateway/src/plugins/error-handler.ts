import type { FastifyInstance } from "fastify";
import { ZodError } from "zod";
import { AppError } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";

/**
 * Единый GlobalErrorHandler для Fastify.
 * - генерирует requestId (Fastify `request.id`);
 * - пишет полный стек в Pino;
 * - сохраняет 500-ки в SystemErrorLog;
 * - возвращает клиенту безопасный JSON без внутренних деталей.
 */
export function registerErrorHandler(app: FastifyInstance): void {
  app.setErrorHandler(async (error, request, reply) => {
    const requestId = request.id;

    // Ожидаемые ошибки приложения (бан, self-ban, not-found и т.п.)
    if (error instanceof AppError) {
      return reply.code(error.statusCode).send({
        error: error.message,
        code: error.code,
        ...(error.payload ?? {}),
        requestId,
      });
    }

    const statusCode = error.statusCode ?? 500;

    // Ошибки валидации (zod-компилятор Fastify или ручной throw)
    if (error instanceof ZodError || statusCode === 400) {
      return reply.code(400).send({
        error: "Bad Request",
        message: error.message,
        requestId,
      });
    }

    // Необработанная ошибка (500 и выше)
    request.log.error({ err: error, requestId }, "Unhandled error");

    if (statusCode >= 500) {
      await prisma.systemErrorLog
        .create({
          data: {
            service: "API_GATEWAY",
            level: "ERROR",
            requestId,
            userId: request.user?.id ?? null,
            routeOrSource: `${request.method} ${request.url}`,
            message: error.message,
            stackTrace: error.stack ?? null,
            context: { statusCode },
          },
        })
        .catch(() => {
          /* логирование не должно ронять обработку ошибки */
        });
    }

    return reply.code(statusCode).send({ error: "Internal Server Error", requestId });
  });
}
