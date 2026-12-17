import { Redis } from "ioredis";
import { getEnv } from "../config/env.js";

let client: Redis | null = null;

/**
 * Ленивый singleton ioredis-клиента.
 * Публикация/подписка Pub/Sub для stream-worker выделяется отдельно —
 * здесь только общий клиент для сессий, rate-limit и OAuth-state.
 */
export function getRedis(): Redis {
  if (!client) {
    client = new Redis(getEnv().REDIS_URL, {
      maxRetriesPerRequest: 3,
      enableOfflineQueue: true,
    });

    client.on("error", (err) => {
      // Не роняем процесс: api-gateway должен жить даже при сбое Redis.
      // eslint-disable-next-line no-console
      console.error("[redis] connection error:", err.message);
    });
  }
  return client;
}
