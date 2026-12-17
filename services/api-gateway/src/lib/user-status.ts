import type { User } from "@prisma/client";
import { prisma } from "./prisma.js";

export interface BanResult {
  banned: boolean;
  bannedUntil: Date | null;
  banReason: string | null;
}

type UserForBanCheck = Pick<User, "id" | "status" | "bannedUntil" | "banReason">;

/**
 * Проверяет статус пользователя и при необходимости автоматически
 * разбанивает (если срок бана истёк).
 *
 * Правила:
 * - status !== BANNED  -> не забанен;
 * - bannedUntil != null && bannedUntil <= now -> разбан (очищаем поля);
 * - иначе -> всё ещё забанен (bannedUntil == null означает «навсегда»).
 */
export async function resolveUserBan(user: UserForBanCheck): Promise<BanResult> {
  if (user.status !== "BANNED") {
    return { banned: false, bannedUntil: null, banReason: null };
  }

  if (user.bannedUntil && user.bannedUntil.getTime() <= Date.now()) {
    await prisma.user.update({
      where: { id: user.id },
      data: { status: "ACTIVE", bannedUntil: null, banReason: null },
    });
    return { banned: false, bannedUntil: null, banReason: null };
  }

  return { banned: true, bannedUntil: user.bannedUntil, banReason: user.banReason };
}
