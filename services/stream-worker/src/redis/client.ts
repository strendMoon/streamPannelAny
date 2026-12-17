import { Redis } from "ioredis";
import { getEnv } from "../config/env.js";

let client: Redis | null = null;

/** Общий клиент (публикация событий/ответов). */
export function getRedis(): Redis {
  if (!client) {
    client = new Redis(getEnv().REDIS_URL, {
      maxRetriesPerRequest: 3,
      enableOfflineQueue: true,
    });
    client.on("error", (err) => {
      // Воркер не должен падать из-за Redis: публикация отложится/повторится.
      // eslint-disable-next-line no-console
      console.error("[stream-worker] redis error:", err.message);
    });
  }
  return client;
}
