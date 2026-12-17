import { randomUUID } from "node:crypto";
import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import { sanitizeText } from "../../lib/sanitize.js";
import { checkRateLimit } from "../../lib/rate-limit.js";
import { publishCommand, type ModerateAction, type Provider } from "../../lib/pubsub.js";
import { prismaToWire } from "../../lib/provider-map.js";
import { waitForReply } from "../../realtime/bus.js";

const CHAT_SEND_INTERVAL_MS = 1500; // 1 сообщение в 1.5 сек
const SEND_REPLY_TIMEOUT_MS = 5000;

async function connectedProviders(userId: string): Promise<Provider[]> {
  const accounts = await prisma.oAuthAccount.findMany({
    where: { userId },
    select: { provider: true },
  });
  return accounts.map((a) => prismaToWire(a.provider));
}

/**
 * Отправка сообщения стримера во все выбранные чаты.
 * Публикует команду `chat:send` в stream-worker и ждёт результат доставки
 * по каждой платформе (request-reply через `stream:send-reply`).
 */
export async function sendChatMessage(
  userId: string,
  message: string,
  providers?: Provider[],
): Promise<{ requestId: string; results: Array<{ provider: Provider; ok: boolean; error?: string }> }> {
  // Rate Limit: 1 сообщение в 1.5 сек
  const rl = await checkRateLimit(`chat-send:${userId}`, 1, CHAT_SEND_INTERVAL_MS);
  if (!rl.allowed) {
    throw new AppError(429, "RATE_LIMITED", "Слишком часто отправляете сообщения", {
      retryAfterSec: rl.retryAfterSec,
    });
  }

  // XSS-санитизация
  const text = sanitizeText(message);
  if (!text) {
    throw new AppError(400, "EMPTY_MESSAGE", "Сообщение пустое после санитизации");
  }

  const targetProviders = providers ?? (await connectedProviders(userId));
  if (targetProviders.length === 0) {
    throw new AppError(400, "NO_PROVIDERS", "Нет подключённых платформ для отправки");
  }

  const requestId = randomUUID();
  const replyPromise = waitForReply(requestId, SEND_REPLY_TIMEOUT_MS);

  await publishCommand({
    type: "chat:send",
    userId,
    requestId,
    message: text,
    providers: targetProviders,
    emittedAt: new Date().toISOString(),
  });

  const reply = await replyPromise;
  return { requestId, results: reply.results };
}

/**
 * Модерация чата (таймаут/бан/разбан) на конкретной платформе.
 * Публикует команду `chat:moderate` в stream-worker и ждёт результат.
 */
export async function moderateChat(
  userId: string,
  input: {
    provider: Provider;
    action: ModerateAction;
    targetUserId: string;
    targetNickname?: string;
    durationSeconds?: number;
  },
): Promise<{ requestId: string; results: Array<{ provider: Provider; ok: boolean; error?: string }> }> {
  const requestId = randomUUID();
  const replyPromise = waitForReply(requestId, SEND_REPLY_TIMEOUT_MS);

  await publishCommand({
    type: "chat:moderate",
    userId,
    requestId,
    provider: input.provider,
    action: input.action,
    targetUserId: input.targetUserId,
    targetNickname: input.targetNickname,
    durationSeconds: input.durationSeconds,
    emittedAt: new Date().toISOString(),
  });

  const reply = await replyPromise;
  return { requestId, results: reply.results };
}
