import { createHash, randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";
import { getEnv } from "../config/env.js";
import { parseDurationToSeconds } from "./duration.js";

const ALGORITHM = "HS256" as const;

export interface AccessTokenPayload {
  sub: string; // userId
  role: string; // роль (информационно; авторизация — по свежей записи в БД)
  sid: string; // id сессии в Redis
  type: "access";
}

export interface RefreshTokenPayload {
  sub: string;
  sid: string;
  type: "refresh";
}

export function signAccessToken(args: { userId: string; role: string; sid: string }): string {
  const env = getEnv();
  const payload: AccessTokenPayload = {
    sub: args.userId,
    role: args.role,
    sid: args.sid,
    type: "access",
  };
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
    algorithm: ALGORITHM,
    expiresIn: parseDurationToSeconds(env.ACCESS_TOKEN_TTL),
  });
}

export function signRefreshToken(args: { userId: string; sid: string }): string {
  const env = getEnv();
  const payload: RefreshTokenPayload = {
    sub: args.userId,
    sid: args.sid,
    type: "refresh",
  };
  return jwt.sign(payload, env.JWT_REFRESH_SECRET, {
    algorithm: ALGORITHM,
    expiresIn: parseDurationToSeconds(env.REFRESH_TOKEN_TTL),
  });
}

function decode<T>(token: string, secret: string, expectedType: string): T {
  const decoded = jwt.verify(token, secret, { algorithms: [ALGORITHM] }) as jwt.JwtPayload;
  if (decoded.type !== expectedType) {
    throw new Error(`Некорректный тип токена (ожидался ${expectedType})`);
  }
  return decoded as unknown as T;
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  return decode<AccessTokenPayload>(token, getEnv().JWT_ACCESS_SECRET, "access");
}

export function verifyRefreshToken(token: string): RefreshTokenPayload {
  return decode<RefreshTokenPayload>(token, getEnv().JWT_REFRESH_SECRET, "refresh");
}

export function generateSessionId(): string {
  return randomBytes(32).toString("base64url");
}

/** Публичный токен браузерного источника OBS (не содержит ПДн). */
export function generateObsToken(): string {
  return randomBytes(32).toString("base64url");
}

export function sha256(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}
