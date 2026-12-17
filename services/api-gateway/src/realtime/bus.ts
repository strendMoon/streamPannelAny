import type { Redis } from "ioredis";
import type { Server } from "socket.io";
import type { Prisma } from "@prisma/client";
import { getRedis } from "../redis/client.js";
import { logger } from "../lib/logger.js";
import { prisma } from "../lib/prisma.js";
import { wireToPrisma } from "../lib/provider-map.js";
import {
  CHANNELS,
  type SendReply,
  type TokenUpdated,
  type WorkerSystemError,
  type StreamEvent,
} from "../lib/pubsub.js";

/**
 * Redis-подписчик api-gateway:
 * - `stream:events:{userId}`  -> ретрансляция в Socket.io-комнату `user:{userId}`;
 * - `stream:send-reply`       -> резолв pending-запросов (request-reply);
 * - `stream:token-updated`    -> запись обновлённых OAuth-токенов в БД;
 * - `stream:system-error`     -> запись ошибок воркера в SystemErrorLog.
 */

let io: Server | null = null;
let subscriber: Redis | null = null;
const subscribedUsers = new Set<string>();

const CHAT_HISTORY_KEY_PREFIX = "chat:history:";
const DONATION_HISTORY_KEY_PREFIX = "donation:history:";
const HISTORY_LIMIT = 50;
const HISTORY_TTL_SECONDS = 24 * 3600;

interface PendingReply {
  resolve: (r: SendReply) => void;
  reject: (e: Error) => void;
  timer: NodeJS.Timeout;
}
const pendingReplies = new Map<string, PendingReply>();

export function initBus(socketServer: Server): void {
  io = socketServer;
  if (subscriber) return;

  subscriber = getRedis().duplicate();
  subscriber.on("message", (channel, message) => {
    void handleMessage(channel, message);
  });
  void subscriber.subscribe(CHANNELS.SEND_REPLY, CHANNELS.TOKEN_UPDATED, CHANNELS.SYSTEM_ERROR);
}

async function handleMessage(channel: string, raw: string): Promise<void> {
  try {
    const payload = JSON.parse(raw) as unknown;

    if (channel === CHANNELS.SEND_REPLY) {
      handleSendReply(payload as SendReply);
      return;
    }
    if (channel === CHANNELS.TOKEN_UPDATED) {
      await handleTokenUpdated(payload as TokenUpdated);
      return;
    }
    if (channel === CHANNELS.SYSTEM_ERROR) {
      await handleWorkerError(payload as WorkerSystemError);
      return;
    }
    if (channel.startsWith(CHANNELS.EVENTS_PREFIX)) {
      const userId = channel.slice(CHANNELS.EVENTS_PREFIX.length);
      io?.to(`user:${userId}`).emit("stream:event", payload as StreamEvent);
      // Персистим историю сообщений/донатов — чтобы виджет/чат показывали их
      // даже после переподключения (не только в реальном времени).
      const type = (payload as StreamEvent).type;
      if (type === "chat.message") {
        void persistEvent(userId, CHAT_HISTORY_KEY_PREFIX, payload as StreamEvent);
      } else if (type === "donation.alert") {
        void persistEvent(userId, DONATION_HISTORY_KEY_PREFIX, payload as StreamEvent);
      }
      return;
    }
  } catch (err) {
    logger.error({ err, channel }, "Ошибка обработки сообщения Redis");
  }
}

function handleSendReply(reply: SendReply): void {
  const pending = pendingReplies.get(reply.requestId);
  if (!pending) return;
  clearTimeout(pending.timer);
  pendingReplies.delete(reply.requestId);
  pending.resolve(reply);
}

async function handleTokenUpdated(p: TokenUpdated): Promise<void> {
  await prisma.oAuthAccount.updateMany({
    where: { userId: p.userId, provider: wireToPrisma(p.provider) },
    data: {
      encryptedAccessToken: p.encryptedAccessToken,
      encryptedRefreshToken: p.encryptedRefreshToken,
      expiresAt: p.expiresAt ? new Date(p.expiresAt) : null,
    },
  });
}

async function handleWorkerError(p: WorkerSystemError): Promise<void> {
  await prisma.systemErrorLog
    .create({
      data: {
        service: "STREAM_WORKER",
        level: p.level,
        userId: p.userId ?? null,
        routeOrSource: p.routeOrSource,
        message: p.message,
        stackTrace: p.stackTrace ?? null,
        context: (p.context as Prisma.InputJsonValue) ?? undefined,
        createdAt: p.createdAt ? new Date(p.createdAt) : undefined,
      },
    })
    .catch((err) => logger.error({ err }, "Не удалось записать SystemErrorLog"));
}

export function subscribeUser(userId: string): void {
  if (!subscriber || subscribedUsers.has(userId)) return;
  subscribedUsers.add(userId);
  void subscriber.subscribe(`${CHANNELS.EVENTS_PREFIX}${userId}`);
}

export function unsubscribeUser(userId: string): void {
  if (!subscriber || !subscribedUsers.has(userId)) return;
  subscribedUsers.delete(userId);
  void subscriber.unsubscribe(`${CHANNELS.EVENTS_PREFIX}${userId}`);
}

async function persistEvent(userId: string, prefix: string, event: StreamEvent): Promise<void> {
  try {
    const redis = getRedis();
    const key = `${prefix}${userId}`;
    await redis.lpush(key, JSON.stringify(event));
    await redis.ltrim(key, 0, HISTORY_LIMIT - 1);
    await redis.expire(key, HISTORY_TTL_SECONDS);
  } catch (err) {
    logger.warn({ err, userId }, "Не удалось сохранить событие в историю");
  }
}

function readHistory(prefix: string, userId: string): Promise<StreamEvent[]> {
  return getRedis()
    .lrange(`${prefix}${userId}`, 0, -1)
    .then((raw) => raw.map((r) => JSON.parse(r) as StreamEvent).reverse());
}

/** Возвращает последние сообщения чата (от старых к новым) для показа при подключении. */
export function getChatHistory(userId: string): Promise<StreamEvent[]> {
  return readHistory(CHAT_HISTORY_KEY_PREFIX, userId);
}

/** Возвращает последние донаты (от старых к новым) для показа при подключении. */
export function getDonationHistory(userId: string): Promise<StreamEvent[]> {
  return readHistory(DONATION_HISTORY_KEY_PREFIX, userId);
}

/** Отправляет событие в комнату конкретного пользователя (no-op, если офлайн). */
export function emitToUser(userId: string, event: string, payload: unknown): void {
  io?.to(`user:${userId}`).emit(event, payload);
}

/** Онлайн ли пользователь (есть активный Socket.io-сокет в его комнате). */
export function isUserOnline(userId: string): boolean {
  return (io?.sockets.adapter.rooms.get(`user:${userId}`)?.size ?? 0) > 0;
}

export function waitForReply(requestId: string, timeoutMs: number): Promise<SendReply> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pendingReplies.delete(requestId);
      reject(new Error("Таймаут ожидания результата отправки"));
    }, timeoutMs);
    pendingReplies.set(requestId, { resolve, reject, timer });
  });
}
