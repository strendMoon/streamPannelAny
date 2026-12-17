import { Server } from "socket.io";
import { buildApp } from "./server.js";
import { getEnv } from "./config/env.js";
import { logger } from "./lib/logger.js";
import { prisma } from "./lib/prisma.js";
import { getRedis } from "./redis/client.js";
import { attachSocketServer } from "./realtime/socket.js";
import { restreamManager } from "./modules/live/restream.manager.js";
import { obsMetrics } from "./modules/live/obs-metrics.service.js";

// Глобальные перехватчики необработанных ошибок
process.on("unhandledRejection", (reason) => {
  logger.fatal({ reason }, "unhandledRejection");
});
process.on("uncaughtException", (err) => {
  logger.fatal({ err }, "uncaughtException");
  process.exit(1);
});

async function main(): Promise<void> {
  const app = await buildApp();
  const env = getEnv();

  let shuttingDown = false;
  async function shutdown(signal: string): Promise<void> {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, "Начало graceful shutdown");

    const forceExit = setTimeout(() => {
      logger.error("Принудительный выход по таймауту shutdown");
      process.exit(1);
    }, 10_000);
    forceExit.unref();

    try {
      obsMetrics.stop();
      await restreamManager.stop();
      await app.close(); // закрывает Fastify + Socket.io
      getRedis().disconnect();
      await prisma.$disconnect();
      logger.info("Shutdown завершён");
      process.exit(0);
    } catch (err) {
      logger.fatal({ err }, "Ошибка при shutdown");
      process.exit(1);
    }
  }

  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));

  await app.listen({ host: env.API_HOST, port: env.API_PORT });

  // Локальный RTMP-приёмник рестрима (OBS -> StreamPanel -> платформы)
  await restreamManager.start();
  obsMetrics.start();

  // Socket.io поверх HTTP-сервера Fastify
  const io = new Server(app.server, {
    cors: {
      origin: env.CORS_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean),
      credentials: true,
    },
  });
  attachSocketServer(io);

  logger.info(`api-gateway: http://${env.API_HOST}:${env.API_PORT}`);
}

main().catch((err) => {
  logger.fatal({ err }, "Fatal bootstrap error");
  process.exit(1);
});
