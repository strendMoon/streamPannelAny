import { prisma } from "../../lib/prisma.js";
import { emitToUser, isUserOnline } from "../../realtime/bus.js";

export type NotificationLevel = "info" | "success" | "warning" | "error";

export interface NotificationDTO {
  id: string;
  type: string;
  level: NotificationLevel;
  title: string;
  message: string | null;
  read: boolean;
  createdAt: string;
}

export interface CreateNotificationInput {
  type?: string;
  level?: NotificationLevel;
  title: string;
  message?: string | null;
}

interface NotificationRow {
  id: string;
  type: string;
  level: string;
  title: string;
  message: string | null;
  read: boolean;
  createdAt: Date;
}

function toDto(n: NotificationRow): NotificationDTO {
  return {
    id: n.id,
    type: n.type,
    level: (n.level as NotificationLevel) ?? "info",
    title: n.title,
    message: n.message,
    read: n.read,
    createdAt: n.createdAt.toISOString(),
  };
}

/**
 * Создаёт уведомление. Если пользователь онлайн — тост доставляется сразу
 * (и помечается delivered), иначе останется не доставленным и придёт при входе.
 */
export async function notifyUser(
  userId: string,
  input: CreateNotificationInput,
): Promise<NotificationDTO> {
  const n = await prisma.notification.create({
    data: {
      userId,
      type: input.type ?? "info",
      level: input.level ?? "info",
      title: input.title,
      message: input.message ?? null,
    },
  });
  const dto = toDto(n);
  if (isUserOnline(userId)) {
    emitToUser(userId, "notification", dto);
    await prisma.notification.update({ where: { id: n.id }, data: { delivered: true } });
  }
  return dto;
}

/** Broadcast всем пользователям: онлайн получают сразу, офлайн — при входе. */
export async function broadcastToAll(input: CreateNotificationInput): Promise<{ delivered: number; online: number }> {
  const users = await prisma.user.findMany({ select: { id: true } });
  let onlineCount = 0;
  for (const u of users) {
    const n = await prisma.notification.create({
      data: {
        userId: u.id,
        type: input.type ?? "broadcast",
        level: input.level ?? "info",
        title: input.title,
        message: input.message ?? null,
      },
    });
    if (isUserOnline(u.id)) {
      emitToUser(u.id, "notification", toDto(n));
      await prisma.notification.update({ where: { id: n.id }, data: { delivered: true } });
      onlineCount++;
    }
  }
  return { delivered: users.length, online: onlineCount };
}

/** Последние уведомления пользователя (новые сверху). */
export async function listNotifications(userId: string, limit = 50): Promise<NotificationDTO[]> {
  const rows = await prisma.notification.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: limit,
  });
  return rows.map(toDto);
}

/** Непрочитанные уведомления (для «колокольчика»). */
export async function listUnread(userId: string, limit = 50): Promise<NotificationDTO[]> {
  const rows = await prisma.notification.findMany({
    where: { userId, read: false },
    orderBy: { createdAt: "desc" },
    take: limit,
  });
  return rows.map(toDto);
}

/** Ещё не доставленные (не показанные тостом) уведомления — для отдачи при подключении. */
export async function listUndelivered(userId: string, limit = 50): Promise<NotificationDTO[]> {
  const rows = await prisma.notification.findMany({
    where: { userId, delivered: false },
    orderBy: { createdAt: "asc" },
    take: limit,
  });
  return rows.map(toDto);
}

/** Помечает уведомления как доставленные (тост показан). */
export async function markDelivered(userId: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await prisma.notification.updateMany({ where: { id: { in: ids }, userId }, data: { delivered: true } });
}

export async function markRead(userId: string, id: string): Promise<void> {
  await prisma.notification.updateMany({ where: { id, userId }, data: { read: true } });
}

export async function markAllRead(userId: string): Promise<void> {
  await prisma.notification.updateMany({ where: { userId, read: false }, data: { read: true } });
}

export async function unreadCount(userId: string): Promise<number> {
  return prisma.notification.count({ where: { userId, read: false } });
}
