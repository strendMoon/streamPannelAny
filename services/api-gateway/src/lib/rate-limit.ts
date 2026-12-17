import { getRedis } from "../redis/client.js";
import { getEnv } from "../config/env.js";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

/**
 * Простейший fixed-window rate limiter поверх Redis (INCR + EXPIRE).
 * Работает корректно при нескольких инстансах api-gateway.
 */
export async function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
): Promise<RateLimitResult> {
  const redis = getRedis();
  const bucket = `rl:${key}`;

  const count = await redis.incr(bucket);
  if (count === 1) {
    // PEXPIRE (мс) — иначе Math.ceil округляет 1.5с до 2с
    await redis.pexpire(bucket, windowMs);
  }
  const ttlMs = Math.max(0, await redis.pttl(bucket));

  return {
    allowed: count <= limit,
    remaining: Math.max(0, limit - count),
    retryAfterSec: Math.ceil(ttlMs / 1000),
  };
}

/**
 * Строгий лимит на попытки входа. Ключ — «IP + логин», чтобы:
 * - один IP не блокировал всех пользователей;
 * - конкретный логин нельзя было брутфорсить с разных IP.
 */
export async function checkLoginRateLimit(login: string, ip: string): Promise<RateLimitResult> {
  const env = getEnv();
  const key = `login:${ip}:${login.toLowerCase()}`;
  return checkRateLimit(key, env.AUTH_RATE_LIMIT_MAX, env.AUTH_RATE_LIMIT_WINDOW_MS);
}
