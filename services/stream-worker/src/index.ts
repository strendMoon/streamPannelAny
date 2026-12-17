import { getEnv } from "./config/env.js";
import { logger } from "./lib/logger.js";
import { StreamManager } from "./worker/stream-manager.js";
import { startCommandSubscriber } from "./redis/subscriber.js";
import { getRedis } from "./redis/client.js";

// Глобальные перехватчики необработанных ошибок
process.on("unhandledRejection", (reason) => {
  logger.fatal({ reason }, "unhandledRejection");
});
process.on("uncaughtException", (err) => {
  logger.fatal({ err }, "uncaughtException");
  process.exit(1);
});

async function main(): Promise<void> {
  getEnv();

  const manager = new StreamManager();
  startCommandSubscriber(manager);
  logger.info("stream-worker запущен, слушаю stream:commands");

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
      await manager.shutdownAll();
      getRedis().disconnect();
      logger.info("Shutdown завершён");
      process.exit(0);
    } catch (err) {
      logger.fatal({ err }, "Ошибка при shutdown");
      process.exit(1);
    }
  }

  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

main().catch((err) => {
  logger.fatal({ err }, "Fatal bootstrap error");
  process.exit(1);
});
