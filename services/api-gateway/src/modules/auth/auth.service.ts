import type { Prisma, User } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import { hashPassword, verifyPassword } from "../../lib/password.js";
import { signAccessToken, signRefreshToken, verifyRefreshToken, sha256, generateObsToken } from "../../lib/tokens.js";
import { createSession, deleteSession, getSession, revokeAllUserSessions } from "../../lib/session.js";
import { resolveUserBan } from "../../lib/user-status.js";
import { checkLoginRateLimit } from "../../lib/rate-limit.js";
import { toPublicUser, type PublicUser } from "../../lib/user-presenter.js";
import { getEnv } from "../../config/env.js";
import { parseDurationToSeconds } from "../../lib/duration.js";
import { DEFAULT_LAYOUT_CONFIG } from "../../lib/layout.js";

export interface TokenBundle {
  accessToken: string;
  refreshToken: string;
  user: PublicUser;
}

/** Создаёт сессию в Redis, JWT-пару и аудит-запись refresh-токена в БД. */
async function issueTokens(user: User, ip: string, userAgent: string): Promise<TokenBundle> {
  const { sid } = await createSession({
    userId: user.id,
    role: user.role,
    userAgent,
    ipAddress: ip,
  });

  const accessToken = signAccessToken({ userId: user.id, role: user.role, sid });
  const refreshToken = signRefreshToken({ userId: user.id, sid });

  // Аудит сессии в БД (Redis — источник истины для отзыва).
  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: sha256(refreshToken),
      expiresAt: new Date(Date.now() + parseDurationToSeconds(getEnv().REFRESH_TOKEN_TTL) * 1000),
      userAgent,
      ipAddress: ip,
    },
  });

  return { accessToken, refreshToken, user: toPublicUser(user) };
}

export async function login(input: {
  login: string;
  password: string;
  ip: string;
  userAgent: string;
}): Promise<TokenBundle> {
  const rl = await checkLoginRateLimit(input.login, input.ip);
  if (!rl.allowed) {
    throw new AppError(429, "RATE_LIMITED", "Слишком много попыток входа. Попробуйте позже.", {
      retryAfterSec: rl.retryAfterSec,
    });
  }

  const user = await prisma.user.findUnique({ where: { login: input.login } });
  if (!user || !(await verifyPassword(user.passwordHash, input.password))) {
    // Единый ответ — не раскрываем, что именно неверно
    throw new AppError(401, "UNAUTHORIZED", "Неверный логин или пароль");
  }

  const ban = await resolveUserBan(user);
  if (ban.banned) {
    await revokeAllUserSessions(user.id);
    throw new AppError(403, "BANNED", "Аккаунт заблокирован", {
      bannedUntil: ban.bannedUntil?.toISOString() ?? null,
      banReason: ban.banReason,
    });
  }

  return issueTokens(user, input.ip, input.userAgent);
}

export async function register(input: {
  login: string;
  password: string;
  nickname: string;
  ip: string;
  userAgent: string;
  privacyPolicyVersion?: string;
}): Promise<TokenBundle> {
  const existing = await prisma.user.findUnique({ where: { login: input.login } });
  if (existing) {
    throw new AppError(409, "CONFLICT", "Логин уже занят");
  }

  const passwordHash = await hashPassword(input.password);
  const user = await prisma.user.create({
    data: {
      login: input.login,
      nickname: input.nickname,
      passwordHash,
      role: "USER",
      status: "ACTIVE",
      forcePasswordChange: false,
      obsWidgetToken: generateObsToken(),
      layoutConfig: DEFAULT_LAYOUT_CONFIG as unknown as Prisma.InputJsonValue,
      privacyAcceptedAt: new Date(),
      privacyPolicyVersion: input.privacyPolicyVersion ?? "1.0",
    },
  });

  // Юридическая фиксация согласия (152-ФЗ)
  await prisma.userConsentLog.create({
    data: {
      userId: user.id,
      consentType: "PRIVACY_POLICY",
      documentVersion: input.privacyPolicyVersion ?? "1.0",
      ipAddress: input.ip,
      userAgent: input.userAgent,
    },
  });

  return issueTokens(user, input.ip, input.userAgent);
}

export async function refresh(refreshToken: string): Promise<{ accessToken: string; user: PublicUser }> {
  let payload;
  try {
    payload = verifyRefreshToken(refreshToken);
  } catch {
    throw new AppError(401, "UNAUTHORIZED", "Недействительный refresh-токен");
  }

  const session = await getSession(payload.sid);
  if (!session || session.userId !== payload.sub) {
    throw new AppError(401, "UNAUTHORIZED", "Сессия отозвана");
  }

  const user = await prisma.user.findUnique({ where: { id: payload.sub } });
  if (!user) {
    throw new AppError(401, "UNAUTHORIZED", "Пользователь не найден");
  }

  const ban = await resolveUserBan(user);
  if (ban.banned) {
    await revokeAllUserSessions(user.id);
    throw new AppError(403, "BANNED", "Аккаунт заблокирован", {
      bannedUntil: ban.bannedUntil?.toISOString() ?? null,
      banReason: ban.banReason,
    });
  }

  const accessToken = signAccessToken({ userId: user.id, role: user.role, sid: payload.sid });
  return { accessToken, user: toPublicUser(user) };
}

/** Смена собственного пароля (любой авторизованный пользователь). */
export async function changePassword(
  userId: string,
  input: { currentPassword: string; newPassword: string },
): Promise<void> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new AppError(404, "NOT_FOUND", "Пользователь не найден");

  if (!(await verifyPassword(user.passwordHash, input.currentPassword))) {
    throw new AppError(400, "WRONG_PASSWORD", "Текущий пароль неверен");
  }

  const passwordHash = await hashPassword(input.newPassword);
  await prisma.user.update({
    where: { id: userId },
    data: { passwordHash, forcePasswordChange: false },
  });
}

export async function logout(refreshToken: string): Promise<void> {
  try {
    const payload = verifyRefreshToken(refreshToken);
    await deleteSession(payload.sid, payload.sub);
    await prisma.refreshToken.updateMany({
      where: { tokenHash: sha256(refreshToken) },
      data: { revokedAt: new Date() },
    });
  } catch {
    // Токен уже недействителен — выход и так состоялся
  }
}
