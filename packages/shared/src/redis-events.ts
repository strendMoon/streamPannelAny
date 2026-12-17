// =============================================================================
// Канонический контракт Redis Pub/Sub между api-gateway и stream-worker.
// Строковые значения каналов и форматы сообщений обязаны совпадать
// с локальными модулями сервисов (api-gateway/lib/pubsub, stream-worker/lib/contracts).
// =============================================================================

export const CHANNELS = {
  // api-gateway -> stream-worker (команды)
  COMMANDS: "stream:commands",
  // stream-worker -> api-gateway (события; суффикс — userId)
  EVENTS_PREFIX: "stream:events:",
  // stream-worker -> api-gateway (ответ на chat:send, request-reply)
  SEND_REPLY: "stream:send-reply",
  // stream-worker -> api-gateway (запись обновлённых OAuth-токенов в БД)
  TOKEN_UPDATED: "stream:token-updated",
  // stream-worker -> api-gateway (запись системных ошибок воркера в БД)
  SYSTEM_ERROR: "stream:system-error",
  // api-gateway -> Socket.io-шлюз (принудительный дисконнект сессий)
  SESSION_REVOKE: "session:revoke",
} as const;

export type ChannelName = (typeof CHANNELS)[keyof typeof CHANNELS];

export type Provider = "vk_live" | "youtube" | "twitch" | "donationalerts";

export type ProviderStatus =
  | "connected"
  | "connecting"
  | "disconnected"
  | "error"
  | "token_expired";

// ---------------------------------------------------------------------------
// Команды (api-gateway -> stream-worker), канал stream:commands
// ---------------------------------------------------------------------------

export interface AccountToken {
  provider: Provider;
  encryptedAccessToken: string;
  encryptedRefreshToken: string | null;
  expiresAt: string | null; // ISO-8601
}

export type StreamCommand =
  | { type: "stream:start"; userId: string; accounts: AccountToken[]; emittedAt: string }
  | { type: "stream:stop"; userId: string; emittedAt: string }
  | {
      type: "chat:send";
      userId: string;
      requestId: string;
      message: string;
      providers?: Provider[];
      emittedAt: string;
    };

// ---------------------------------------------------------------------------
// События (stream-worker -> api-gateway), канал stream:events:{userId}
// ---------------------------------------------------------------------------

export interface ChatMessageEvent {
  type: "chat.message";
  userId: string;
  provider: Provider;
  channelId: string;
  author: { id: string; nickname: string; avatarUrl?: string };
  text: string; // уже санитизирован
  sentAt: string;
}

export interface DonationAlertEvent {
  type: "donation.alert";
  userId: string;
  provider: Provider;
  amount: number;
  currency: string;
  username: string;
  message?: string;
  sentAt: string;
}

export interface ProviderStatusEvent {
  type: "provider.status";
  userId: string;
  provider: Provider;
  status: ProviderStatus;
  message?: string;
  updatedAt: string;
}

export interface DeliveryResult {
  provider: Provider;
  ok: boolean;
  error?: string;
}

export interface ChatSendResultEvent {
  type: "chat.send_result";
  userId: string;
  requestId: string;
  results: DeliveryResult[];
}

export type StreamEvent =
  | ChatMessageEvent
  | DonationAlertEvent
  | ProviderStatusEvent
  | ChatSendResultEvent;

// ---------------------------------------------------------------------------
// Служебные сообщения (worker -> gateway)
// ---------------------------------------------------------------------------

// Канал stream:send-reply
export interface SendReply {
  requestId: string;
  userId: string;
  results: DeliveryResult[];
}

// Канал stream:token-updated
export interface TokenUpdated {
  userId: string;
  provider: Provider;
  encryptedAccessToken: string;
  encryptedRefreshToken: string | null;
  expiresAt: string | null;
}

// Канал stream:system-error (воркер ретранслирует ошибку для записи в SystemErrorLog)
export interface WorkerSystemError {
  service: "stream-worker";
  level: "ERROR" | "WARN" | "FATAL";
  userId?: string | null;
  routeOrSource: string;
  message: string;
  stackTrace?: string | null;
  context?: Record<string, unknown> | null;
  createdAt: string;
}

// Канал session:revoke
export interface RevokeSessionsCommand {
  type: "revoke_sessions";
  userId: string;
  reason: "ban" | "unban" | "delete" | "password_change" | "admin_action";
  emittedAt: string;
}
