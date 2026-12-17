import { prisma } from "../../lib/prisma.js";
import { decryptSecret } from "../../lib/crypto.util.js";

/** Платформы, для которых доступен локальный рестрим (RTMP). */
export const RESTREAM_PROVIDERS = ["twitch", "youtube", "kick", "vk_live"] as const;
export type RestreamProvider = (typeof RESTREAM_PROVIDERS)[number];

export const RESTREAM_META: Record<
  RestreamProvider,
  { label: string; defaultRtmpUrl: string; requiresUrl: boolean }
> = {
  twitch: { label: "Twitch", defaultRtmpUrl: "rtmp://live.twitch.tv/app", requiresUrl: false },
  youtube: { label: "YouTube", defaultRtmpUrl: "rtmp://a.rtmp.youtube.com/live2", requiresUrl: false },
  kick: {
    label: "Kick",
    defaultRtmpUrl: "rtmps://fa723fc1b171.global-contribute.live-video.net:443/app",
    requiresUrl: false,
  },
  vk_live: { label: "VK Video Live", defaultRtmpUrl: "", requiresUrl: true },
};

export interface StoredRestreamTarget {
  /** Зашифрованный ключ потока (AES-256-GCM, формат v1.<base64url>). */
  streamKey?: string;
  /** RTMP/RTMPS-сервер платформы (переопределение пресета). */
  rtmpUrl?: string;
  enabled?: boolean;
}

export interface StoredLiveSettings {
  restream?: {
    targets?: Partial<Record<RestreamProvider, StoredRestreamTarget>>;
  };
}

export function parseLiveSettings(raw: unknown): StoredLiveSettings {
  if (!raw || typeof raw !== "object") return {};
  const obj = raw as Record<string, unknown>;
  const restreamRaw = obj.restream;
  if (!restreamRaw || typeof restreamRaw !== "object") return { restream: { targets: {} } };
  const targetsRaw = (restreamRaw as Record<string, unknown>).targets;
  const targets: Partial<Record<RestreamProvider, StoredRestreamTarget>> = {};
  if (targetsRaw && typeof targetsRaw === "object") {
    for (const p of RESTREAM_PROVIDERS) {
      const t = (targetsRaw as Record<string, unknown>)[p];
      if (!t || typeof t !== "object") continue;
      const rec = t as Record<string, unknown>;
      const target: StoredRestreamTarget = {};
      if (typeof rec.streamKey === "string" && rec.streamKey.length > 0) target.streamKey = rec.streamKey;
      if (typeof rec.rtmpUrl === "string") target.rtmpUrl = rec.rtmpUrl;
      if (typeof rec.enabled === "boolean") target.enabled = rec.enabled;
      targets[p] = target;
    }
  }
  return { restream: { targets } };
}

/** Конфиг рестрима пользователя для рантайма (ключи расшифрованы). */
export interface RuntimeRestreamTarget {
  provider: RestreamProvider;
  streamKey: string | null;
  rtmpUrl: string;
  enabled: boolean;
}

/** Приводит RTMP/RTMPS-адрес к каноническому виду (убирает лишний слэш, чинит Kick). */
export function normalizeRestreamUrl(provider: RestreamProvider, raw?: string): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return "";
  if (provider === "kick") {
    try {
      const u = new URL(trimmed);
      if (u.hostname.toLowerCase().endsWith("global-contribute.live-video.net")) {
        return RESTREAM_META.kick.defaultRtmpUrl;
      }
    } catch {
      /* невалидный URL — вернём как есть, его отклонит валидация */
    }
  }
  return trimmed.replace(/\/+$/, "");
}

export function resolveRtmpUrl(provider: RestreamProvider, storedUrl?: string): string {
  const custom = normalizeRestreamUrl(provider, storedUrl);
  const def = RESTREAM_META[provider].defaultRtmpUrl;
  if (!custom || custom === def) return def;
  return custom;
}

/** Загружает настройки рестрима пользователя из БД (расшифровывая ключи). */
export async function loadRestreamConfig(userId: string): Promise<RuntimeRestreamTarget[]> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { liveSettings: true },
  });
  const settings = parseLiveSettings(user?.liveSettings);
  const targets = settings.restream?.targets ?? {};

  return RESTREAM_PROVIDERS.map((provider) => {
    const stored = targets[provider];
    let streamKey: string | null = null;
    if (stored?.streamKey) {
      try {
        streamKey = decryptSecret(stored.streamKey);
      } catch {
        streamKey = null;
      }
    }
    return {
      provider,
      streamKey,
      rtmpUrl: resolveRtmpUrl(provider, stored?.rtmpUrl),
      enabled: stored?.enabled !== false,
    };
  });
}
