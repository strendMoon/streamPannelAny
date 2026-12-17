import { z } from "zod";
import { loadEnvFile } from "../lib/dotenv.js";

// Загружаем .env до первого обращения к getEnv()
loadEnvFile();

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
  LOG_DIR: z.string().optional(),
  LOG_ROTATE_SIZE: z.string().default("10M"),
  LOG_ROTATE_FILES: z.coerce.number().int().positive().default(7),

  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),

  API_HOST: z.string().default("0.0.0.0"),
  API_PORT: z.coerce.number().int().positive().default(3000),
  CORS_ORIGINS: z.string().default("http://localhost:5173"),
  FRONTEND_URL: z.string().default("http://localhost:5173"),

  // Единый источник публичного URL (для Docker/туннеля меняем только эти 3)
  APP_URL: z.string().default("http://localhost:8080"),
  CORS_ORIGIN: z.string().default("http://localhost:8080"),
  OAUTH_REDIRECT_BASE: z.string().default(""), // пусто -> APP_URL

  JWT_ACCESS_SECRET: z.string().min(16),
  JWT_REFRESH_SECRET: z.string().min(16),
  ACCESS_TOKEN_TTL: z.string().default("15m"),
  REFRESH_TOKEN_TTL: z.string().default("7d"),

  // 32 байта base64 (AES-256-GCM)
  ENCRYPTION_KEY: z.string().min(1),
  OBS_TOKEN_SECRET: z.string().min(16),

  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(300),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
  AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
  ADMIN_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(60),
  ADMIN_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),

  // Swagger UI (преобразование "true"/"false" -> boolean)
  ENABLE_SWAGGER: z.enum(["true", "false"]).default("false").transform((v) => v === "true"),

  VK_CLIENT_ID: z.string().default(""),
  VK_CLIENT_SECRET: z.string().default(""),
  VK_REDIRECT_URI: z.string().default(""),
  YOUTUBE_CLIENT_ID: z.string().default(""),
  YOUTUBE_CLIENT_SECRET: z.string().default(""),
  YOUTUBE_REDIRECT_URI: z.string().default(""),
  TWITCH_CLIENT_ID: z.string().default(""),
  TWITCH_CLIENT_SECRET: z.string().default(""),
  TWITCH_REDIRECT_URI: z.string().default(""),
  DONATIONALERTS_CLIENT_ID: z.string().default(""),
  DONATIONALERTS_CLIENT_SECRET: z.string().default(""),
  DONATIONALERTS_REDIRECT_URI: z.string().default(""),
  KICK_CLIENT_ID: z.string().default(""),
  KICK_CLIENT_SECRET: z.string().default(""),
  KICK_REDIRECT_URI: z.string().default(""),

  SEED_ADMIN_PASSWORD: z.string().default("Admin"),
  SEED_STREAMER_PASSWORD: z.string().default("Streamer"),

  // --- Локальный рестрим (OBS -> StreamPanel -> платформы) ---
  RTMP_HOST: z.string().default("127.0.0.1"),
  RTMP_PORT: z.coerce.number().int().positive().max(65535).default(1935),
  // HTTP-FLV сервер для предпросмотра локального потока OBS в браузере
  PREVIEW_HTTP_PORT: z.coerce.number().int().positive().max(65535).default(8001),
  // OBS WebSocket (метрики CPU/битрейт OBS); пусто -> берётся из конфига OBS
  OBS_WS_URL: z.string().default(""),
  OBS_WS_PASSWORD: z.string().default(""),
  OBS_WS_CONFIG: z.string().default(""),
  // Порог предупреждения о нагрузке CPU OBS (%) и пауза между алертами (сек)
  OBS_CPU_WARN_PERCENT: z.coerce.number().min(1).max(100).default(85),
  OBS_ALERT_COOLDOWN_SEC: z.coerce.number().int().positive().default(180),
  // Путь к ffmpeg (пусто -> ffmpeg-static из node_modules)
  FFMPEG_PATH: z.string().default(""),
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

    // Вывод эффективных значений из APP_URL / CORS_ORIGIN / OAUTH_REDIRECT_BASE
    const data = parsed.data;
    const redirectBase = (data.OAUTH_REDIRECT_BASE || data.APP_URL).replace(/\/$/, "");
    data.FRONTEND_URL = data.APP_URL;
    data.CORS_ORIGINS = data.CORS_ORIGIN;
    if (!data.VK_REDIRECT_URI) data.VK_REDIRECT_URI = `${redirectBase}/api/oauth/vk/callback`;
    if (!data.YOUTUBE_REDIRECT_URI) data.YOUTUBE_REDIRECT_URI = `${redirectBase}/api/oauth/youtube/callback`;
    if (!data.TWITCH_REDIRECT_URI) data.TWITCH_REDIRECT_URI = `${redirectBase}/api/oauth/twitch/callback`;
    if (!data.DONATIONALERTS_REDIRECT_URI) data.DONATIONALERTS_REDIRECT_URI = `${redirectBase}/api/oauth/da/callback`;
    if (!data.KICK_REDIRECT_URI) data.KICK_REDIRECT_URI = `${redirectBase}/api/oauth/kick/callback`;

    cached = data;
  }
  return cached;
}
