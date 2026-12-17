import { getRedis } from "../redis/client.js";

/**
 * Redis Pub/Sub — контракт между api-gateway и stream-worker.
 * Зеркалит `@stream-panel/shared/src/redis-events.ts` (значения должны совпадать).
 */

export const CHANNELS = {
  COMMANDS: "stream:commands",
  EVENTS_PREFIX: "stream:events:",
  SEND_REPLY: "stream:send-reply",
  TOKEN_UPDATED: "stream:token-updated",
  SYSTEM_ERROR: "stream:system-error",
  SESSION_REVOKE: "session:revoke",
} as const;

export type Provider = "vk_live" | "youtube" | "twitch" | "donationalerts" | "kick";
export type ProviderStatus =
  | "connected"
  | "connecting"
  | "disconnected"
  | "error"
  | "token_expired";

export type ModerateAction = "timeout" | "ban" | "unban";

export interface AccountToken {
  provider: Provider;
  encryptedAccessToken: string;
  encryptedRefreshToken: string | null;
  expiresAt: string | null;
}

export type StreamCommand =
  | { type: "stream:start"; userId: string; accounts: AccountToken[]; emittedAt: string }
  | { type: "stream:stop"; userId: string; emittedAt: string }
  | { type: "chat:send"; userId: string; requestId: string; message: string; providers?: Provider[]; emittedAt: string }
  | {
      type: "chat:moderate";
      userId: string;
      requestId: string;
      provider: Provider;
      action: ModerateAction;
      targetUserId: string;
      targetNickname?: string;
      durationSeconds?: number;
      emittedAt: string;
    };

export interface ChatMessageEvent {
  type: "chat.message";
  userId: string;
  provider: Provider;
  channelId: string;
  author: { id: string; nickname: string; avatarUrl?: string };
  text: string;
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

export interface SendReply {
  requestId: string;
  userId: string;
  results: DeliveryResult[];
}

export interface TokenUpdated {
  userId: string;
  provider: Provider;
  encryptedAccessToken: string;
  encryptedRefreshToken: string | null;
  expiresAt: string | null;
}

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

export type RevokeReason = "ban" | "unban" | "delete" | "password_change" | "admin_action";

export interface RevokeSessionsCommand {
  type: "revoke_sessions";
  userId: string;
  reason: RevokeReason;
  emittedAt: string;
}

// --- Публикация -----------------------------------------------------------

export async function publishCommand(cmd: StreamCommand): Promise<void> {
  await getRedis().publish(CHANNELS.COMMANDS, JSON.stringify(cmd));
}

export async function publishRevokeSessions(userId: string, reason: RevokeReason): Promise<void> {
  const payload: RevokeSessionsCommand = {
    type: "revoke_sessions",
    userId,
    reason,
    emittedAt: new Date().toISOString(),
  };
  await getRedis().publish(CHANNELS.SESSION_REVOKE, JSON.stringify(payload));
}
