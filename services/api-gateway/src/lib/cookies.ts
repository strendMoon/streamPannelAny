import type { FastifyReply } from "fastify";
import { getEnv } from "../config/env.js";
import { parseDurationToSeconds } from "./duration.js";

export const REFRESH_COOKIE = "refresh_token";
export const REFRESH_COOKIE_PATH = "/api/auth";

/**
 * Refresh-токен — в HttpOnly cookie.
 * `Secure` включается в production (за HTTPS). В dev (http://localhost)
 * `secure: false`, иначе браузер не пришлёт cookie.
 * `SameSite=Strict` закрывает CSRF на /api/auth/refresh.
 */
export function setRefreshCookie(reply: FastifyReply, token: string): void {
  const env = getEnv();
  reply.setCookie(REFRESH_COOKIE, token, {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "strict",
    path: REFRESH_COOKIE_PATH,
    maxAge: parseDurationToSeconds(env.REFRESH_TOKEN_TTL),
  });
}

export function clearRefreshCookie(reply: FastifyReply): void {
  reply.clearCookie(REFRESH_COOKIE, { path: REFRESH_COOKIE_PATH });
}
