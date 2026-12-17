import type { Prisma, User, SystemErrorLog, ServiceName, OAuthProvider } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import { hashPassword, verifyPassword } from "../../lib/password.js";
import { revokeAllUserSessions } from "../../lib/session.js";
import { publishRevokeSessions } from "../../lib/pubsub.js";
import { generateObsToken } from "../../lib/tokens.js";
import { logAdminAction } from "../../lib/audit.js";

// ---------------------------------------------------------------------------
// Вспомогательные типы и маппинги
// ---------------------------------------------------------------------------

const SERVICE_MAP: Record<"api-gateway" | "stream-worker", ServiceName> = {
  "api-gateway": "API_GATEWAY",
  "stream-worker": "STREAM_WORKER",
};

type UserWithProviders = User & { oauthAccounts: Array<{ provider: OAuthProvider }> };

export interface PlatformFlags {
  vkLive: boolean;
  youtube: boolean;
  twitch: boolean;
  donationalerts: boolean;
  kick: boolean;
}

function emptyFlags(): PlatformFlags {
  return { vkLive: false, youtube: false, twitch: false, donationalerts: false, kick: false };
}

function toPlatformFlags(accounts: Array<{ provider: OAuthProvider }>): PlatformFlags {
  const flags = emptyFlags();
  for (const acc of accounts) {
    if (acc.provider === "VK_LIVE") flags.vkLive = true;
    else if (acc.provider === "YOUTUBE") flags.youtube = true;
    else if (acc.provider === "TWITCH") flags.twitch = true;
    else if (acc.provider === "DONATIONALERTS") flags.donationalerts = true;
    else if (acc.provider === "KICK") flags.kick = true;
  }
  return flags;
}

function toAdminUserDto(user: UserWithProviders) {
  return {
    id: user.id,
    nickname: user.nickname,
    role: user.role,
    status: user.status,
    bannedUntil: user.bannedUntil?.toISOString() ?? null,
    banReason: user.banReason,
    platforms: toPlatformFlags(user.oauthAccounts),
    createdAt: user.createdAt.toISOString(),
  };
}

function serviceToWire(service: ServiceName): "api-gateway" | "stream-worker" {
  return service === "API_GATEWAY" ? "api-gateway" : "stream-worker";
}

// ---------------------------------------------------------------------------
// Статистика
// ---------------------------------------------------------------------------

export async function getStats() {
  const since = new Date(Date.now() - 24 * 3600 * 1000);

  const [total, active, banned, unresolvedErrors, connections] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { status: "ACTIVE" } }),
    prisma.user.count({ where: { status: "BANNED" } }),
    prisma.systemErrorLog.count({ where: { isResolved: false, createdAt: { gte: since } } }),
    // Только агрегированные счётчики — без доступа к токенам и содержимому
    prisma.oAuthAccount.groupBy({ by: ["provider"], _count: { _all: true } }),
  ]);

  const platforms = { vkLive: 0, youtube: 0, twitch: 0, donationalerts: 0, kick: 0 };
  for (const row of connections) {
    if (row.provider === "VK_LIVE") platforms.vkLive = row._count._all;
    else if (row.provider === "YOUTUBE") platforms.youtube = row._count._all;
    else if (row.provider === "TWITCH") platforms.twitch = row._count._all;
    else if (row.provider === "DONATIONALERTS") platforms.donationalerts = row._count._all;
    else if (row.provider === "KICK") platforms.kick = row._count._all;
  }

  return {
    users: { total, active, banned },
    platforms,
    unresolvedErrorsLast24h: unresolvedErrors,
  };
}

// ---------------------------------------------------------------------------
// Пользователи
// ---------------------------------------------------------------------------

export interface ListUsersQuery {
  search?: string;
  status?: "ACTIVE" | "BANNED";
  role?: "USER" | "SUPERADMIN";
  page: number;
  pageSize: number;
}

export async function listUsers(query: ListUsersQuery) {
  const where: Prisma.UserWhereInput = {};
  if (query.search) {
    where.nickname = { contains: query.search, mode: "insensitive" };
  }
  if (query.status) where.status = query.status;
  if (query.role) where.role = query.role;

  const [items, total] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      // Только provider — без токенов
      include: { oauthAccounts: { select: { provider: true } } },
    }),
    prisma.user.count({ where }),
  ]);

  return {
    items: items.map(toAdminUserDto),
    total,
    page: query.page,
    pageSize: query.pageSize,
  };
}

interface BanInput {
  durationDays?: number | null;
  customUntil?: string | null;
  reason: string;
}

function computeBannedUntil(input: BanInput): Date | null {
  if (input.customUntil) return new Date(input.customUntil);
  if (input.durationDays === null) return null; // бессрочно
  if (typeof input.durationDays === "number") {
    return new Date(Date.now() + input.durationDays * 24 * 3600 * 1000);
  }
  return null; // по умолчанию бессрочно
}

export async function banUser(admin: User, targetId: string, input: BanInput, ip: string) {
  if (admin.id === targetId) {
    throw new AppError(400, "SELF_BAN", "Нельзя заблокировать самого себя");
  }

  const target = await prisma.user.findUnique({ where: { id: targetId } });
  if (!target) throw new AppError(404, "NOT_FOUND", "Пользователь не найден");

  const bannedUntil = computeBannedUntil(input);

  await prisma.user.update({
    where: { id: targetId },
    data: { status: "BANNED", bannedUntil, banReason: input.reason },
  });

  // Мгновенный отзыв: сессии в Redis + команда на отключение сокетов
  await revokeAllUserSessions(targetId);
  await publishRevokeSessions(targetId, "ban");

  await logAdminAction(
    admin.id,
    "user.ban",
    "user",
    targetId,
    {
      reason: input.reason,
      bannedUntil: bannedUntil?.toISOString() ?? null,
      targetLogin: target.login,
    },
    ip,
  );

  const updated = await prisma.user.findUniqueOrThrow({
    where: { id: targetId },
    include: { oauthAccounts: { select: { provider: true } } },
  });
  return toAdminUserDto(updated);
}

export async function unbanUser(admin: User, targetId: string, ip: string) {
  const target = await prisma.user.findUnique({ where: { id: targetId } });
  if (!target) throw new AppError(404, "NOT_FOUND", "Пользователь не найден");

  await prisma.user.update({
    where: { id: targetId },
    data: { status: "ACTIVE", bannedUntil: null, banReason: null },
  });

  await logAdminAction(admin.id, "user.unban", "user", targetId, { targetLogin: target.login }, ip);

  const updated = await prisma.user.findUniqueOrThrow({
    where: { id: targetId },
    include: { oauthAccounts: { select: { provider: true } } },
  });
  return toAdminUserDto(updated);
}

export async function updateUser(
  admin: User,
  targetId: string,
  input: { nickname?: string; role?: "USER" | "SUPERADMIN"; forcePasswordChange?: boolean },
  ip: string,
) {
  const target = await prisma.user.findUnique({ where: { id: targetId } });
  if (!target) throw new AppError(404, "NOT_FOUND", "Пользователь не найден");

  // Запрет понижать последнего SUPERADMIN
  if (target.role === "SUPERADMIN" && input.role === "USER") {
    await ensureNotLastSuperadmin();
  }

  const updated = await prisma.user.update({
    where: { id: targetId },
    data: {
      nickname: input.nickname,
      role: input.role,
      forcePasswordChange: input.forcePasswordChange,
    },
    include: { oauthAccounts: { select: { provider: true } } },
  });

  await logAdminAction(
    admin.id,
    "user.update",
    "user",
    targetId,
    { changes: input, targetLogin: target.login },
    ip,
  );

  return toAdminUserDto(updated);
}

export async function reissueObsToken(admin: User, targetId: string, ip: string) {
  const target = await prisma.user.findUnique({ where: { id: targetId } });
  if (!target) throw new AppError(404, "NOT_FOUND", "Пользователь не найден");

  const obsWidgetToken = generateObsToken();
  const updated = await prisma.user.update({
    where: { id: targetId },
    data: { obsWidgetToken },
  });

  // Старые OBS-ссылки становятся недействительными
  await publishRevokeSessions(targetId, "admin_action");

  await logAdminAction(admin.id, "user.reissue_token", "user", targetId, { targetLogin: target.login }, ip);

  return { id: updated.id, obsWidgetToken };
}

export async function deleteUser(admin: User, targetId: string, ip: string) {
  if (admin.id === targetId) {
    throw new AppError(400, "SELF_DELETE", "Нельзя удалить самого себя");
  }

  const target = await prisma.user.findUnique({ where: { id: targetId } });
  if (!target) throw new AppError(404, "NOT_FOUND", "Пользователь не найден");

  if (target.role === "SUPERADMIN") {
    await ensureNotLastSuperadmin();
  }

  await revokeAllUserSessions(targetId);
  await publishRevokeSessions(targetId, "delete");

  await prisma.user.delete({ where: { id: targetId } });

  await logAdminAction(
    admin.id,
    "user.delete",
    "user",
    targetId,
    { targetLogin: target.login, targetRole: target.role },
    ip,
  );

  return { ok: true as const };
}

export async function changeOwnPassword(
  admin: User,
  input: { currentPassword: string; newPassword: string },
  ip: string,
) {
  if (!(await verifyPassword(admin.passwordHash, input.currentPassword))) {
    throw new AppError(400, "WRONG_PASSWORD", "Текущий пароль неверен");
  }

  const passwordHash = await hashPassword(input.newPassword);
  await prisma.user.update({
    where: { id: admin.id },
    data: { passwordHash, forcePasswordChange: false },
  });

  // Принудительный re-login на всех устройствах
  await revokeAllUserSessions(admin.id);
  await publishRevokeSessions(admin.id, "password_change");

  await logAdminAction(admin.id, "profile.change_password", "user", admin.id, {}, ip);

  return { ok: true as const };
}

async function ensureNotLastSuperadmin(): Promise<void> {
  const count = await prisma.user.count({ where: { role: "SUPERADMIN" } });
  if (count <= 1) {
    throw new AppError(400, "LAST_SUPERADMIN", "Нельзя понизить или удалить последнего SUPERADMIN");
  }
}

// ---------------------------------------------------------------------------
// Мониторинг ошибок (SystemErrorLog)
// ---------------------------------------------------------------------------

type ErrorRow = Pick<
  SystemErrorLog,
  "id" | "service" | "level" | "requestId" | "userId" | "routeOrSource" | "message" | "isResolved" | "createdAt"
> & { stackTrace?: string | null; context?: Prisma.JsonValue | null };

function toErrorListItem(row: ErrorRow) {
  return {
    id: row.id,
    service: serviceToWire(row.service),
    level: row.level,
    requestId: row.requestId,
    userId: row.userId,
    routeOrSource: row.routeOrSource,
    message: row.message,
    isResolved: row.isResolved,
    createdAt: row.createdAt.toISOString(),
  };
}

export interface ListErrorsQuery {
  service?: "api-gateway" | "stream-worker";
  level?: "ERROR" | "WARN" | "FATAL";
  isResolved?: boolean;
  page: number;
  pageSize: number;
}

export async function listErrors(query: ListErrorsQuery) {
  const where: Prisma.SystemErrorLogWhereInput = {};
  if (query.service) where.service = SERVICE_MAP[query.service];
  if (query.level) where.level = query.level;
  if (query.isResolved !== undefined) where.isResolved = query.isResolved;

  const [items, total] = await Promise.all([
    prisma.systemErrorLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      // Полный stackTrace — только в детальном эндпоинте
      select: {
        id: true,
        service: true,
        level: true,
        requestId: true,
        userId: true,
        routeOrSource: true,
        message: true,
        isResolved: true,
        createdAt: true,
      },
    }),
    prisma.systemErrorLog.count({ where }),
  ]);

  return {
    items: items.map(toErrorListItem),
    total,
    page: query.page,
    pageSize: query.pageSize,
  };
}

export async function getErrorDetail(id: string) {
  const err = await prisma.systemErrorLog.findUnique({ where: { id } });
  if (!err) throw new AppError(404, "NOT_FOUND", "Запись не найдена");
  return {
    ...toErrorListItem(err),
    stackTrace: err.stackTrace,
    context: err.context,
  };
}

export async function resolveError(id: string, adminId: string, ip: string) {
  const err = await prisma.systemErrorLog.findUnique({ where: { id } });
  if (!err) throw new AppError(404, "NOT_FOUND", "Запись не найдена");

  const updated = await prisma.systemErrorLog.update({
    where: { id },
    data: { isResolved: true },
  });

  await logAdminAction(adminId, "error.resolve", "system_error_log", id, {}, ip);

  return {
    ...toErrorListItem(updated),
    stackTrace: updated.stackTrace,
    context: updated.context,
  };
}

export async function cleanupErrors(adminId: string, ip: string) {
  const cutoff = new Date(Date.now() - 30 * 24 * 3600 * 1000);
  const result = await prisma.systemErrorLog.deleteMany({ where: { createdAt: { lt: cutoff } } });

  await logAdminAction(
    adminId,
    "error.cleanup",
    "system_error_log",
    null,
    { deletedCount: result.count, olderThan: cutoff.toISOString() },
    ip,
  );

  return { deletedCount: result.count };
}

// ---------------------------------------------------------------------------
// Аудит
// ---------------------------------------------------------------------------

export async function listAuditLogs(query: { page: number; pageSize: number }) {
  const [rows, total] = await Promise.all([
    prisma.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      include: { admin: { select: { id: true, login: true, nickname: true } } },
    }),
    prisma.auditLog.count(),
  ]);

  const items = rows.map((row) => ({
    id: row.id,
    action: row.action,
    targetType: row.targetType,
    targetId: row.targetId,
    details: row.details,
    ipAddress: row.ipAddress,
    createdAt: row.createdAt.toISOString(),
    admin: row.admin,
  }));

  return { items, total, page: query.page, pageSize: query.pageSize };
}
