import type { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import { getEnv } from "../../config/env.js";

export interface DonationAlertsSettings {
  showName: boolean;
  showMessage: boolean;
  showAmount: boolean;
  fontSize: number;
  fontColor: string;
  accentColor: string;
  width: number;
  height: number;
}

export const DEFAULT_DONATION_SETTINGS: DonationAlertsSettings = {
  showName: true,
  showMessage: true,
  showAmount: true,
  fontSize: 20,
  fontColor: "#ffffff",
  accentColor: "#9146ff",
  width: 400,
  height: 300,
};

export const WIDGET_IDS = [
  "unified_chat",
  "chat_vk_live",
  "chat_youtube",
  "chat_twitch",
  "chat_kick",
  "donation_feed",
  "control_panel",
  "preview_obs",
  "preview_twitch",
  "preview_youtube",
  "preview_kick",
  "preview_vk_live",
] as const;
export type WidgetId = (typeof WIDGET_IDS)[number];

export interface WidgetEmbedSettings {
  /** Прозрачность фона (0 — полностью прозрачный, 100 — непрозрачный чёрный). */
  bgOpacity: number;
  fontSize: number;
  width: number;
  height: number;
  textAlign: "left" | "center" | "right";
  verticalAlign: "top" | "middle" | "bottom";
  /** Цвет ника зрителя. */
  nicknameColor: string;
  /** Цвет текста сообщения. */
  textColor: string;
  showEmojis: boolean;
}

export function defaultEmbedSettings(widgetId: WidgetId): WidgetEmbedSettings {
  const base: WidgetEmbedSettings = {
    bgOpacity: 0,
    fontSize: 20,
    width: 400,
    height: 600,
    textAlign: "left",
    verticalAlign: "bottom",
    nicknameColor: "#ffffff",
    textColor: "#ffffff",
    showEmojis: true,
  };
  if (widgetId === "donation_feed") {
    return {
      ...base,
      bgOpacity: 30,
      width: 420,
      height: 300,
      textAlign: "center",
      verticalAlign: "middle",
    };
  }
  if (widgetId === "control_panel") {
    return { ...base, width: 420, height: 420 };
  }
  if (widgetId.startsWith("preview_")) {
    return { ...base, width: 640, height: 360, textAlign: "center", verticalAlign: "middle" };
  }
  return base;
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function normalizeColor(value: unknown, fallback: string): string {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}

export function normalizeEmbedSettings(raw: unknown, widgetId: WidgetId): WidgetEmbedSettings {
  const def = defaultEmbedSettings(widgetId);
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const align = obj.textAlign === "center" || obj.textAlign === "right" ? obj.textAlign : "left";
  const vAlign =
    obj.verticalAlign === "top" || obj.verticalAlign === "middle" || obj.verticalAlign === "bottom"
      ? obj.verticalAlign
      : def.verticalAlign;
  return {
    bgOpacity: clampNumber(obj.bgOpacity, 0, 100, def.bgOpacity),
    fontSize: clampNumber(obj.fontSize, 10, 120, def.fontSize),
    width: clampNumber(obj.width, 100, 3840, def.width),
    height: clampNumber(obj.height, 80, 2160, def.height),
    textAlign: align,
    verticalAlign: vAlign,
    nicknameColor: normalizeColor(obj.nicknameColor, def.nicknameColor),
    textColor: normalizeColor(obj.textColor, def.textColor),
    showEmojis: typeof obj.showEmojis === "boolean" ? obj.showEmojis : def.showEmojis,
  };
}

export function isWidgetId(id: string): id is WidgetId {
  return (WIDGET_IDS as readonly string[]).includes(id);
}

export interface WidgetSettings {
  donationalerts?: DonationAlertsSettings;
  widgets: Record<WidgetId, WidgetEmbedSettings>;
}

export interface WidgetSettingsPatch {
  donationalerts?: Partial<DonationAlertsSettings>;
}

function normalizeWidgetMap(raw: unknown): Record<WidgetId, WidgetEmbedSettings> {
  const source = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const result = {} as Record<WidgetId, WidgetEmbedSettings>;
  for (const id of WIDGET_IDS) {
    result[id] = normalizeEmbedSettings(source[id], id);
  }
  return result;
}

/** Возвращает настройки виджетов пользователя (со значениями по умолчанию). */
export async function getWidgetSettings(userId: string): Promise<WidgetSettings> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { widgetSettings: true } });
  const raw = (user?.widgetSettings as Record<string, unknown> | null) ?? {};
  return {
    donationalerts: { ...DEFAULT_DONATION_SETTINGS, ...(raw.donationalerts as object | undefined) },
    widgets: normalizeWidgetMap(raw.widgets),
  };
}

/** Обновляет настройки DonationAlerts (частичное слияние), сохраняя настройки OBS-виджетов. */
export async function updateWidgetSettings(
  userId: string,
  patch: WidgetSettingsPatch,
): Promise<WidgetSettings> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { widgetSettings: true },
  });
  if (!user) throw new AppError(404, "NOT_FOUND", "Пользователь не найден");
  const raw =
    user.widgetSettings && typeof user.widgetSettings === "object"
      ? (user.widgetSettings as Record<string, unknown>)
      : {};
  const current = await getWidgetSettings(userId);
  const nextDonation = { ...current.donationalerts, ...patch.donationalerts };
  const nextRaw: Record<string, unknown> = {
    ...raw,
    donationalerts: nextDonation,
    widgets: current.widgets,
  };
  await prisma.user.update({
    where: { id: userId },
    data: { widgetSettings: nextRaw as Prisma.InputJsonObject },
  });
  return getWidgetSettings(userId);
}

export interface WidgetEmbedResult {
  widgetId: WidgetId;
  settings: WidgetEmbedSettings;
  embedUrl: string;
}

function buildEmbedUrl(widgetId: WidgetId, obsWidgetToken: string): string {
  const base = getEnv().FRONTEND_URL.replace(/\/$/, "");
  return `${base}/widget/${widgetId}/${obsWidgetToken}`;
}

export async function getWidgetEmbedSettings(userId: string, widgetId: WidgetId): Promise<WidgetEmbedResult> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { obsWidgetToken: true, widgetSettings: true },
  });
  if (!user) throw new AppError(404, "NOT_FOUND", "Пользователь не найден");
  const settings = await getWidgetSettings(userId);
  return {
    widgetId,
    settings: settings.widgets[widgetId],
    embedUrl: buildEmbedUrl(widgetId, user.obsWidgetToken),
  };
}

export async function updateWidgetEmbedSettings(
  userId: string,
  widgetId: WidgetId,
  patch: Partial<WidgetEmbedSettings>,
): Promise<WidgetEmbedResult> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { obsWidgetToken: true, widgetSettings: true },
  });
  if (!user) throw new AppError(404, "NOT_FOUND", "Пользователь не найден");

  const raw =
    user.widgetSettings && typeof user.widgetSettings === "object"
      ? (user.widgetSettings as Record<string, unknown>)
      : {};
  const current = await getWidgetSettings(userId);
  const nextWidgets: Record<string, WidgetEmbedSettings> = { ...current.widgets };
  nextWidgets[widgetId] = normalizeEmbedSettings(
    { ...current.widgets[widgetId], ...patch },
    widgetId,
  );

  const nextRaw: Record<string, unknown> = {
    ...raw,
    widgets: nextWidgets,
  };

  await prisma.user.update({
    where: { id: userId },
    data: { widgetSettings: nextRaw as Prisma.InputJsonObject },
  });

  return {
    widgetId,
    settings: nextWidgets[widgetId],
    embedUrl: buildEmbedUrl(widgetId, user.obsWidgetToken),
  };
}
