import { z } from "zod";
import { loadEnvFile } from "../lib/dotenv.js";

loadEnvFile();

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
  LOG_DIR: z.string().optional(),
  LOG_ROTATE_SIZE: z.string().default("10M"),
  LOG_ROTATE_FILES: z.coerce.number().int().positive().default(14),

  REDIS_URL: z.string().min(1),

  // 32 байта base64 — AES-256-GCM для OAuth-токенов
  ENCRYPTION_KEY: z.string().min(1),

  // OAuth-провайдеры (для автообновления access token)
  VK_CLIENT_ID: z.string().default(""),
  VK_CLIENT_SECRET: z.string().default(""),
  YOUTUBE_CLIENT_ID: z.string().default(""),
  YOUTUBE_CLIENT_SECRET: z.string().default(""),
  TWITCH_CLIENT_ID: z.string().default(""),
  TWITCH_CLIENT_SECRET: z.string().default(""),
  DONATIONALERTS_CLIENT_ID: z.string().default(""),
  DONATIONALERTS_CLIENT_SECRET: z.string().default(""),
  KICK_CLIENT_ID: z.string().default(""),
  KICK_CLIENT_SECRET: z.string().default(""),

  // Пауза перед остановкой слушателей без активных сокетов
  IDLE_STOP_MS: z.coerce.number().int().positive().default(60_000),
  // Экспоненциальная пауза переподключения (мс через запятую): 2с -> 5с -> 15с -> 30с
  RECONNECT_BACKOFF_MS: z.string().default("2000,5000,15000,30000"),
});

export type Env = z.infer<typeof EnvSchema>;

let cached: Env | null = null;

export function getEnv(): Env {
  if (!cached) {
    const parsed = EnvSchema.safeParse(process.env);
    if (!parsed.success) {
      // eslint-disable-next-line no-console
      console.error("Некорректная конфигурация окружения:\n", JSON.stringify(parsed.error.issues, null, 2));
      throw new Error("Invalid environment configuration");
    }
    cached = parsed.data;
  }
  return cached;
}
