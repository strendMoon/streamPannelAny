export type Role = "user" | "superadmin";
export type UserStatus = "active" | "banned";

export interface User {
  id: string;
  nickname: string;
  login: string;
  role: Role;
  status: UserStatus;
  bannedUntil: string | null;
  banReason: string | null;
  forcePasswordChange: boolean;
  createdAt: string;
}

export interface PlatformFlags {
  vkLive: boolean;
  youtube: boolean;
  twitch: boolean;
  donationalerts: boolean;
  kick: boolean;
}

export interface OAuthConnection {
  provider: "VK_LIVE" | "YOUTUBE" | "TWITCH" | "DONATIONALERTS" | "KICK";
  providerUserId: string;
  metadata: Record<string, unknown> | null;
  scope: string | null;
  expiresAt: string | null;
  createdAt: string;
}

export interface Profile {
  user: User;
  platforms: PlatformFlags;
  connections: OAuthConnection[];
  obsWidgetToken: string;
  obsChatUrl: string;
  obsAlertsUrl: string;
}

// --- Admin ---
export interface AdminUser {
  id: string;
  nickname: string;
  role: "USER" | "SUPERADMIN";
  status: "ACTIVE" | "BANNED";
  bannedUntil: string | null;
  banReason: string | null;
  platforms: PlatformFlags;
  createdAt: string;
}

export interface AdminStats {
  users: { total: number; active: number; banned: number };
  platforms: { vkLive: number; youtube: number; twitch: number; donationalerts: number; kick: number };
  unresolvedErrorsLast24h: number;
}

export interface ErrorLog {
  id: string;
  service: "api-gateway" | "stream-worker";
  level: "ERROR" | "WARN" | "FATAL";
  requestId: string | null;
  userId: string | null;
  routeOrSource: string;
  message: string;
  isResolved: boolean;
  createdAt: string;
}

export interface ErrorLogDetail extends ErrorLog {
  stackTrace: string | null;
  context: unknown;
}

export interface AuditLogEntry {
  id: string;
  action: string;
  targetType: string | null;
  targetId: string | null;
  details: unknown;
  ipAddress: string | null;
  createdAt: string;
  admin: { id: string; login: string; nickname: string } | null;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export type Provider = "vk_live" | "youtube" | "twitch" | "donationalerts" | "kick";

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

export interface WidgetEmbedSettings {
  bgOpacity: number;
  fontSize: number;
  width: number;
  height: number;
  textAlign: "left" | "center" | "right";
  verticalAlign: "top" | "middle" | "bottom";
  nicknameColor: string;
  textColor: string;
  showEmojis: boolean;
}

export interface WidgetEmbedSettingsResponse {
  widgetId: string;
  settings: WidgetEmbedSettings;
  embedUrl: string;
}

export interface WidgetSettings {
  donationalerts?: DonationAlertsSettings;
  widgets?: Record<string, WidgetEmbedSettings>;
}

export interface LayoutModule {
  x: number;
  y: number;
  w: number;
  h: number;
  visible: boolean;
}
export type LayoutConfig = Record<string, LayoutModule>;

// --- Прямая трансляция / локальный рестрим ---
export type RestreamProvider = "twitch" | "youtube" | "kick" | "vk_live";

export interface LivePlatformStatus {
  provider: RestreamProvider;
  label: string;
  connected: boolean;
  live: boolean;
  viewers: number | null;
  subscribers: number | null;
  title: string | null;
  category: string | null;
  channelUrl: string | null;
  embedChannel: string | null;
  updatedAt: string | null;
}

export type RestreamTargetStatusValue =
  | "idle"
  | "connecting"
  | "active"
  | "error"
  | "disabled"
  | "no_key";

export interface RestreamTargetStatus {
  provider: RestreamProvider;
  label: string;
  streamKeySet: boolean;
  streamKeyTail: string | null;
  rtmpUrl: string;
  defaultRtmpUrl: string;
  requiresRtmpUrl: boolean;
  enabled: boolean;
  status: RestreamTargetStatusValue;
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

export interface ObsMetrics {
  connected: boolean;
  outputActive: boolean;
  cpuUsage: number | null;
  bitrateKbps: number | null;
  fps: number | null;
  durationSec: number | null;
  updatedAt: string | null;
  error: string | null;
}

export interface LiveOverview {
  platforms: LivePlatformStatus[];
  obsMetrics: ObsMetrics;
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
      previewUrl: string | null;
    };
    status: RestreamOverallStatus;
    targets: RestreamTargetStatus[];
  };
}

export interface RestreamTargetPatch {
  streamKey?: string;
  rtmpUrl?: string;
  enabled?: boolean;
}
