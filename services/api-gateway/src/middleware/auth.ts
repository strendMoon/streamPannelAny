import type { FastifyReply, FastifyRequest } from "fastify";
import { prisma } from "../lib/prisma.js";
import { verifyAccessToken } from "../lib/tokens.js";
import { getSession, revokeAllUserSessions } from "../lib/session.js";
import { resolveUserBan, type BanResult } from "../lib/user-status.js";

function sendUnauthorized(reply: FastifyReply, message: string): void {
  void reply.code(401).send({ ok: false, error: { code: "UNAUTHORIZED", message } });
}

function sendBanResponse(reply: FastifyReply, ban: BanResult): void {
  void reply.code(403).send({
    ok: false,
    error: {
      code: "BANNED",
      message: "Аккаунт заблокирован",
      bannedUntil: ban.bannedUntil?.toISOString() ?? null,
      banReason: ban.banReason,
    },
  });
}

/**
 * Обязательная аутентификация (preHandler):
 *  1. проверка Bearer access-токена;
 *  2. проверка живой сессии в Redis (мгновенный отзыв);
 *  3. загрузка пользователя из БД (свежие роль/статус);
 *  4. авто-разбан по истечении срока либо 403 с деталями бана + отзыв сессий.
 */
export async function authenticate(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const header = request.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    sendUnauthorized(reply, "Требуется авторизация");
    return;
  }

  let payload;
  try {
    payload = verifyAccessToken(header.slice("Bearer ".length));
  } catch {
    sendUnauthorized(reply, "Недействительный или истёкший токен");
    return;
  }

  const session = await getSession(payload.sid);
  if (!session || session.userId !== payload.sub) {
    sendUnauthorized(reply, "Сессия отозвана");
    return;
  }

  const user = await prisma.user.findUnique({ where: { id: payload.sub } });
  if (!user) {
    sendUnauthorized(reply, "Пользователь не найден");
    return;
  }

  const ban = await resolveUserBan(user);
  if (ban.banned) {
    await revokeAllUserSessions(user.id);
    sendBanResponse(reply, ban);
    return;
  }

  request.user = user;
}

/**
 * «Мягкая» аутентификация: при наличии валидного токена заполняет
 * `request.user`, иначе молча продолжает (для публичных эндпоинтов,
 * например фиксации согласия на cookies).
 */
export async function tryAuthenticate(request: FastifyRequest, _reply: FastifyReply): Promise<void> {
  const header = request.headers.authorization;
  if (!header?.startsWith("Bearer ")) return;

  try {
    const payload = verifyAccessToken(header.slice("Bearer ".length));
    const session = await getSession(payload.sid);
    if (!session || session.userId !== payload.sub) return;

    const user = await prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user) return;

    const ban = await resolveUserBan(user);
    if (ban.banned) return;

    request.user = user;
  } catch {
    // Публичный эндпоинт: невалидный токен не является ошибкой
  }
}

/**
 * Проверка роли. Использовать вместе с `authenticate`:
 *   preHandler: [authenticate, requireRole("SUPERADMIN")]
 */
export function requireRole(role: "USER" | "SUPERADMIN") {
  // async — чтобы Fastify корректно продолжил цепочку preHandler-хуков
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    if (!request.user) {
      sendUnauthorized(reply, "Требуется авторизация");
      return;
    }
    if (request.user.role !== role) {
      void reply.code(403).send({
        ok: false,
        error: { code: "FORBIDDEN", message: "Недостаточно прав" },
      });
    }
  };
}

export const requireSuperadmin = requireRole("SUPERADMIN");
