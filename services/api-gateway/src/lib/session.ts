import type { Role } from "@prisma/client";
import { getRedis } from "../redis/client.js";
import { getEnv } from "../config/env.js";
import { generateSessionId } from "./tokens.js";
import { parseDurationToSeconds } from "./duration.js";

const SESSION_PREFIX = "session:";
const USER_SESSIONS_PREFIX = "sessions:user:";

export interface SessionData {
  userId: string;
  role: Role;
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: number;
}

/**
 * Сессии живут в Redis и являются источником истины для отзыва.
 * Access-токен (15 мин) проверяется по наличию сессии — это даёт
 * «мгновенный» отзыв без ожидания истечения JWT.
 */

function sessionTtlSeconds(): number {
  return parseDurationToSeconds(getEnv().REFRESH_TOKEN_TTL);
}

export async function createSession(
  data: Omit<SessionData, "createdAt">,
): Promise<{ sid: string; session: SessionData }> {
  const sid = generateSessionId();
  const session: SessionData = { ...data, createdAt: Date.now() };

  const redis = getRedis();
  await redis
    .multi()
    .set(`${SESSION_PREFIX}${sid}`, JSON.stringify(session), "EX", sessionTtlSeconds())
    .sadd(`${USER_SESSIONS_PREFIX}${data.userId}`, sid)
    .exec();

  return { sid, session };
}

export async function getSession(sid: string): Promise<SessionData | null> {
  const raw = await getRedis().get(`${SESSION_PREFIX}${sid}`);
  return raw ? (JSON.parse(raw) as SessionData) : null;
}

export async function deleteSession(sid: string, userId?: string): Promise<void> {
  const redis = getRedis();
  await redis.del(`${SESSION_PREFIX}${sid}`);
  if (userId) {
    await redis.srem(`${USER_SESSIONS_PREFIX}${userId}`, sid);
  }
}

/** Отзываем все активные сессии пользователя (например, при бане). */
export async function revokeAllUserSessions(userId: string): Promise<void> {
  const redis = getRedis();
  const key = `${USER_SESSIONS_PREFIX}${userId}`;
  const sids = await redis.smembers(key);
  if (sids.length > 0) {
    await redis.del(...sids.map((sid) => `${SESSION_PREFIX}${sid}`));
  }
  await redis.del(key);
}
