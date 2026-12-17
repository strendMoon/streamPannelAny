import { join } from "node:path";
import pino from "pino";
import { getEnv } from "../config/env.js";

const REDACT_PATHS = [
  "password",
  "token",
  "accessToken",
  "refreshToken",
  "authorization",
  "cookie",
  "*.password",
  "*.token",
  "*.accessToken",
  "*.refreshToken",
  "*.authorization",
  "*.cookie",
  "headers.authorization",
  "headers.cookie",
  "*.encryptedAccessToken",
  "*.encryptedRefreshToken",
  "*.clientSecret",
  "*.secret",
];

/**
 * Структурированный логгер Pino:
 * - консоль (stdout через pino/file);
 * - logs/app.log (все уровни);
 * - logs/error.log (только error+);
 * ежедневная ротация через pino-roll (pino.transport).
 */
export function createLogger(): pino.Logger {
  const env = getEnv();

  const targets: Array<{ target: string; level: string; options: Record<string, unknown> }> = [
    { target: "pino/file", level: env.LOG_LEVEL, options: { destination: 1 } },
  ];

  if (env.LOG_DIR) {
    targets.push({
      target: "pino-roll",
      level: env.LOG_LEVEL,
      options: { file: join(env.LOG_DIR, "app.log"), frequency: "daily", mkdir: true },
    });
    targets.push({
      target: "pino-roll",
      level: "error",
      options: { file: join(env.LOG_DIR, "error.log"), frequency: "daily", mkdir: true },
    });
  }

  const transport = pino.transport({ targets });
  return pino(
    {
      level: env.LOG_LEVEL,
      redact: { paths: REDACT_PATHS, censor: "[REDACTED]" },
      base: { service: "api-gateway" },
    },
    transport,
  );
}

export const logger = createLogger();
