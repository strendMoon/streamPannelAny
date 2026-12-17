import type { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { decryptSecret, encryptSecret } from "../../lib/crypto.util.js";
import { logger } from "../../lib/logger.js";
import {
  RESTREAM_META,
  normalizeRestreamUrl,
  parseLiveSettings,
  type StoredRestreamTarget,
} from "./live.config.js";
import { restreamManager } from "./restream.manager.js";

/**
 * Сохраняет актуальный ключ потока Kick (полученный через API по scope
 * `streamkey:read`) в liveSettings в зашифрованном виде и обновляет рестрим.
 * Вызывается при привязке Kick и при обновлении данных профиля — если стример
 * сбросил ключ в Kick Dashboard, он подтянется автоматически.
 */
export async function syncKickStreamKey(userId: string, rawKey: string): Promise<boolean> {
  const key = rawKey.trim();
  if (!key) return false;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { liveSettings: true },
  });
  if (!user) return false;

  const current = parseLiveSettings(user.liveSettings);
  const targets: Partial<Record<"twitch" | "youtube" | "kick" | "vk_live", StoredRestreamTarget>> = {
    ...(current.restream?.targets ?? {}),
  };
  const existing = targets.kick;

  if (existing?.streamKey) {
    try {
      if (decryptSecret(existing.streamKey) === key) return false;
    } catch {
      /* повреждённый шифр — перезапишем */
    }
  }

  const cur: StoredRestreamTarget = { ...(existing ?? {}) };
  cur.streamKey = encryptSecret(key);
  if (cur.rtmpUrl) {
    const norm = normalizeRestreamUrl("kick", cur.rtmpUrl);
    if (!norm || norm === RESTREAM_META.kick.defaultRtmpUrl) delete cur.rtmpUrl;
    else cur.rtmpUrl = norm;
  }
  targets.kick = cur;

  const rawSettings =
    user.liveSettings && typeof user.liveSettings === "object"
      ? (user.liveSettings as Record<string, unknown>)
      : {};
  const nextSettings: Record<string, unknown> = {
    ...rawSettings,
    restream: { ...(rawSettings.restream as object | undefined), targets },
  };

  await prisma.user.update({
    where: { id: userId },
    data: { liveSettings: nextSettings as Prisma.InputJsonObject },
  });

  try {
    await restreamManager.syncUser(userId);
  } catch (err) {
    logger.warn({ err, userId }, "Не удалось применить ключ Kick к рестриму");
  }
  logger.info({ userId, keyTail: key.slice(-4) }, "Ключ потока Kick синхронизирован из API");
  return true;
}
