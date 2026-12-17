import type { OAuthProvider, Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import { encryptSecret } from "../../lib/crypto.util.js";
import { getEnv } from "../../config/env.js";
import { refreshPlatformData } from "../profile/profile.service.js";
import {
  RESTREAM_META,
  RESTREAM_PROVIDERS,
  loadRestreamConfig,
  normalizeRestreamUrl,
  parseLiveSettings,
  resolveRtmpUrl,
  type RestreamProvider,
  type StoredRestreamTarget,
} from "./live.config.js";
import { restreamManager, type RestreamRuntimeSnapshot, type TargetStatus } from "./restream.manager.js";
import { obsMetrics, type ObsMetricsSnapshot } from "./obs-metrics.service.js";

type WireProvider = "vk_live" | "youtube" | "twitch" | "kick";

const PLATFORM_DEFS: Array<{ prisma: OAuthProvider; wire: WireProvider; label: string }> = [
  { prisma: "TWITCH", wire: "twitch", label: "Twitch" },
  { prisma: "YOUTUBE", wire: "youtube", label: "YouTube" },
  { prisma: "KICK", wire: "kick", label: "Kick" },
  { prisma: "VK_LIVE", wire: "vk_live", label: "VK Video Live" },
];

export interface LivePlatformStatus {
  provider: WireProvider;
  label: string;
  connected: boolean;
  live: boolean;
  viewers: number | null;
  subscribers: number | null;
  title: string | null;
  category: string | null;
  channelUrl: string | null;
  /** Идентификатор канала для встроенного плеера платформы (login/slug/channelId/nick). */
  embedChannel: string | null;
  updatedAt: string | null;
}

export interface RestreamTargetStatus {
  provider: RestreamProvider;
  label: string;
  streamKeySet: boolean;
  streamKeyTail: string | null;
  rtmpUrl: string;
  defaultRtmpUrl: string;
  requiresRtmpUrl: boolean;
  enabled: boolean;
  status: TargetStatus;
  error: string | null;
  startedAt: string | null;
  restarts: number;
}

export type RestreamOverallStatus =
  | "unavailable"
  | "idle"
  | "no_targets"
  | "connecting"
  | "active"
  | "partial"
  | "error";

export interface LiveOverview {
  platforms: LivePlatformStatus[];
  obsMetrics: ObsMetricsSnapshot;
  restream: {
    available: boolean;
    error: string | null;
    ingest: {
      url: string;
      host: string;
      port: number;
      active: boolean;
      bitrateKbps: number;
      fps: number;
      width: number;
      height: number;
      startedAt: string | null;
      /** URL HTTP-FLV предпросмотра локального потока OBS (если доступен). */
      previewUrl: string | null;
    };
    status: RestreamOverallStatus;
    targets: RestreamTargetStatus[];
  };
}

function asString(v: unknown): string | null {
  return typeof v === "string" && v.length > 0 ? v : null;
}

function asNumber(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  return null;
}

function urlTail(url: string | null): string | null {
  if (!url) return null;
  try {
    const parts = new URL(url).pathname.split("/").filter(Boolean);
    return parts.length > 0 ? decodeURIComponent(parts[parts.length - 1]) : null;
  } catch {
    return null;
  }
}

function extractEmbedChannel(provider: WireProvider, m: Record<string, unknown>): string | null {
  const channelUrl = asString(m.channelUrl);
  switch (provider) {
    case "twitch":
      return asString(m.login) ?? urlTail(channelUrl);
    case "youtube":
      return asString(m.channelId) ?? urlTail(channelUrl);
    case "kick":
      return asString(m.slug) ?? urlTail(channelUrl);
    case "vk_live":
      return urlTail(channelUrl) ?? asString(m.displayName);
  }
}

export async function getLiveOverviewByToken(obsToken: string): Promise<LiveOverview> {
  const user = await prisma.user.findUnique({
    where: { obsWidgetToken: obsToken },
    select: { id: true },
  });
  if (!user) throw new AppError(404, "NOT_FOUND", "Виджет не найден");
  return getLiveOverview(user.id);
}

export async function getLiveOverview(userId: string): Promise<LiveOverview> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      obsWidgetToken: true,
      liveSettings: true,
      oauthAccounts: {
        select: { provider: true, metadata: true, updatedAt: true },
      },
    },
  });
  if (!user) throw new AppError(404, "NOT_FOUND", "Пользователь не найден");

  const accounts = new Map(user.oauthAccounts.map((a) => [a.provider, a]));

  const platforms: LivePlatformStatus[] = PLATFORM_DEFS.map((def) => {
    const acc = accounts.get(def.prisma);
    if (!acc) {
      return {
        provider: def.wire,
        label: def.label,
        connected: false,
        live: false,
        viewers: null,
        subscribers: null,
        title: null,
        category: null,
        channelUrl: null,
        embedChannel: null,
        updatedAt: null,
      };
    }
    const m = (acc.metadata ?? {}) as Record<string, unknown>;
    const isLive = m.isLive === true;
    const subscribers =
      asNumber(m.followers) ?? asNumber(m.subscriberCount) ?? asNumber(m.activeSubscribersCount) ?? null;
    const title =
      asString(m.streamTitle) ?? asString(m.channelTitle) ?? asString(m.displayName) ?? null;
    const category = asString(m.category) ?? null;
    return {
      provider: def.wire,
      label: def.label,
      connected: true,
      live: isLive,
      viewers: isLive ? (asNumber(m.viewerCount) ?? 0) : 0,
      subscribers,
      title,
      category,
      channelUrl: asString(m.channelUrl),
      embedChannel: extractEmbedChannel(def.wire, m),
      updatedAt: acc.updatedAt.toISOString(),
    };
  });

  const config = await loadRestreamConfig(userId);
  const runtime = restreamManager.getRuntime(userId);
  const env = getEnv();
  const hostForUrl = env.RTMP_HOST === "0.0.0.0" || env.RTMP_HOST === "::" ? "127.0.0.1" : env.RTMP_HOST;
  const ingestUrl = `rtmp://${hostForUrl}:${env.RTMP_PORT}/live/${user.obsWidgetToken}`;
  const previewUrl = restreamManager.isPreviewAvailable
    ? `http://${hostForUrl}:${env.PREVIEW_HTTP_PORT}/live/${user.obsWidgetToken}.flv`
    : null;

  const targets: RestreamTargetStatus[] = RESTREAM_PROVIDERS.map((provider) => {
    const cfg = config.find((c) => c.provider === provider);
    const rt = runtime.targets[provider];
    const meta = RESTREAM_META[provider];
    const key = cfg?.streamKey ?? null;

    let status: TargetStatus;
    if (!key) status = "no_key";
    else if (!cfg?.enabled) status = "disabled";
    else if (!runtime.ingest.active) status = "idle";
    else status = rt.status;

    const storedUrl = cfg?.rtmpUrl && cfg.rtmpUrl !== meta.defaultRtmpUrl ? cfg.rtmpUrl : undefined;

    return {
      provider,
      label: meta.label,
      streamKeySet: Boolean(key),
      streamKeyTail: key ? key.slice(-4) : null,
      rtmpUrl: storedUrl ?? meta.defaultRtmpUrl,
      defaultRtmpUrl: meta.defaultRtmpUrl,
      requiresRtmpUrl: meta.requiresUrl,
      enabled: cfg?.enabled !== false,
      status,
      error: status === "error" ? rt.error : null,
      startedAt: rt.startedAt ? new Date(rt.startedAt).toISOString() : null,
      restarts: rt.restarts,
    };
  });

  const status = computeOverallStatus(runtime, targets);

  return {
    platforms,
    obsMetrics: obsMetrics.getMetrics(),
    restream: {
      available: runtime.available,
      error: runtime.error,
      ingest: {
        url: ingestUrl,
        host: hostForUrl,
        port: env.RTMP_PORT,
        active: runtime.ingest.active,
        bitrateKbps: runtime.ingest.bitrateKbps,
        fps: runtime.ingest.fps,
        width: runtime.ingest.width,
        height: runtime.ingest.height,
        startedAt: runtime.ingest.startedAt ? new Date(runtime.ingest.startedAt).toISOString() : null,
        previewUrl,
      },
      status,
      targets,
    },
  };
}

function computeOverallStatus(runtime: RestreamRuntimeSnapshot, targets: RestreamTargetStatus[]): RestreamOverallStatus {
  if (!runtime.available) return "unavailable";
  if (!runtime.ingest.active) return "idle";
  const configured = targets.filter((t) => t.streamKeySet && t.enabled);
  if (configured.length === 0) return "no_targets";
  const active = configured.filter((t) => t.status === "active").length;
  const connecting = configured.filter((t) => t.status === "connecting").length;
  const errored = configured.filter((t) => t.status === "error").length;
  if (active > 0 && (connecting > 0 || errored > 0)) return "partial";
  if (active > 0) return "active";
  if (errored > 0 && connecting === 0) return "error";
  return "connecting";
}

export interface RestreamTargetPatch {
  streamKey?: string;
  rtmpUrl?: string;
  enabled?: boolean;
}

export interface UpdateRestreamInput {
  targets?: Partial<Record<RestreamProvider, RestreamTargetPatch>>;
}

export async function updateRestreamSettings(
  userId: string,
  input: UpdateRestreamInput,
): Promise<LiveOverview> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { liveSettings: true },
  });
  if (!user) throw new AppError(404, "NOT_FOUND", "Пользователь не найден");

  const current = parseLiveSettings(user.liveSettings);
  const targets: Partial<Record<RestreamProvider, StoredRestreamTarget>> = {
    ...(current.restream?.targets ?? {}),
  };

  for (const provider of RESTREAM_PROVIDERS) {
    const patch = input.targets?.[provider];
    if (!patch) continue;
    const cur: StoredRestreamTarget = { ...(targets[provider] ?? {}) };

    if (patch.streamKey !== undefined) {
      const key = patch.streamKey.trim();
      if (key) cur.streamKey = encryptSecret(key);
      else delete cur.streamKey;
    }
    if (patch.rtmpUrl !== undefined) {
      const rawUrl = patch.rtmpUrl.trim();
      if (rawUrl && !/^rtmps?:\/\//i.test(rawUrl)) {
        throw new AppError(400, "VALIDATION_ERROR", `Некорректный RTMP-адрес для ${RESTREAM_META[provider].label}`);
      }
      const url = normalizeRestreamUrl(provider, rawUrl);
      if (url && url !== RESTREAM_META[provider].defaultRtmpUrl) cur.rtmpUrl = url;
      else delete cur.rtmpUrl;
    }
    if (patch.enabled !== undefined) cur.enabled = patch.enabled;

    if (cur.streamKey || cur.rtmpUrl || cur.enabled !== undefined) targets[provider] = cur;
    else delete targets[provider];
  }

  // Проверяем, что для каждого ключа есть RTMP-сервер (у VK Live он свой).
  for (const provider of RESTREAM_PROVIDERS) {
    const t = targets[provider];
    if (!t?.streamKey) continue;
    const url = resolveRtmpUrl(provider, t.rtmpUrl);
    if (!url) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        `Укажите RTMP-сервер для ${RESTREAM_META[provider].label}: ключ потока задан`,
      );
    }
    if (!/^rtmps?:\/\//i.test(url)) {
      throw new AppError(400, "VALIDATION_ERROR", `Некорректный RTMP-адрес для ${RESTREAM_META[provider].label}`);
    }
  }

  const nextSettings: Record<string, unknown> = {
    ...(user.liveSettings && typeof user.liveSettings === "object" ? (user.liveSettings as Record<string, unknown>) : {}),
    restream: { targets },
  };

  await prisma.user.update({
    where: { id: userId },
    data: { liveSettings: nextSettings as Prisma.InputJsonObject },
  });

  await restreamManager.syncUser(userId);
  return getLiveOverview(userId);
}

export async function refreshLiveOverview(userId: string): Promise<LiveOverview> {
  await refreshPlatformData(userId);
  return getLiveOverview(userId);
}
