import type { DeliveryResult, Provider, StreamCommand } from "../lib/contracts.js";
import type { ProviderController } from "../providers/base.js";
import { createProviderController } from "../providers/index.js";
import { getEnv } from "../config/env.js";
import { logger } from "../lib/logger.js";
import { encryptSecret } from "../lib/crypto.util.js";
import {
  publishEvent,
  publishSendReply,
  publishTokenUpdated,
  publishSystemError,
} from "../redis/publisher.js";
import { sendMessageToProviders } from "./message-sender.js";

interface UserStream {
  userId: string;
  controllers: Map<Provider, ProviderController>;
  stopTimer: NodeJS.Timeout | null;
}

type StartCommand = Extract<StreamCommand, { type: "stream:start" }>;
type StopCommand = Extract<StreamCommand, { type: "stream:stop" }>;
type ChatSendCommand = Extract<StreamCommand, { type: "chat:send" }>;
type ModerateCommand = Extract<StreamCommand, { type: "chat:moderate" }>;

/**
 * Управляет подключениями к платформам на каждого стримера.
 * Каждая платформа изолирована: сбой одного контроллера не влияет на остальные.
 */
export class StreamManager {
  private streams = new Map<string, UserStream>();

  async handleStart(cmd: StartCommand): Promise<void> {
    const existing = this.streams.get(cmd.userId);
    if (existing) {
      // Стример вернулся — отменяем запланированную остановку
      if (existing.stopTimer) {
        clearTimeout(existing.stopTimer);
        existing.stopTimer = null;
      }
      return;
    }

    const stream: UserStream = { userId: cmd.userId, controllers: new Map(), stopTimer: null };
    this.streams.set(cmd.userId, stream);

    for (const account of cmd.accounts) {
      const controller = createProviderController(cmd.userId, account, getEnv());
      this.wire(controller);
      stream.controllers.set(account.provider, controller);
      // Стартуем независимо: ошибка одного провайдера не блокирует остальные
      controller.start().catch((err) => this.logError(cmd.userId, account.provider, err));
    }
  }

  async handleStop(cmd: StopCommand): Promise<void> {
    const stream = this.streams.get(cmd.userId);
    if (!stream || stream.stopTimer) return;

    // Остановка через IDLE_STOP_MS, если стример не вернулся
    stream.stopTimer = setTimeout(() => {
      stream.stopTimer = null;
      void this.stopStream(cmd.userId);
    }, getEnv().IDLE_STOP_MS);
    stream.stopTimer.unref?.();
  }

  async handleChatSend(cmd: ChatSendCommand): Promise<void> {
    const stream = this.streams.get(cmd.userId);
    const providers = cmd.providers ?? Array.from(stream?.controllers.keys() ?? []);

    const targets: Array<{ provider: Provider; controller: ProviderController }> = [];
    const results: DeliveryResult[] = [];

    // Для каждой запрошенной платформы даём результат: подключённые отправляем,
    // неподключённые — с понятной причиной (а не молча пропускаем).
    for (const p of providers) {
      const controller = stream?.controllers.get(p);
      if (controller?.isConnected) {
        targets.push({ provider: p, controller });
      } else {
        results.push({ provider: p, ok: false, error: this.notReadyReason(p, controller) });
      }
    }

    const sent = await sendMessageToProviders(targets, cmd.message);
    results.push(...sent);

    // Ответ в api-gateway (request-reply для REST) + событие для Socket.io
    await publishSendReply({ requestId: cmd.requestId, userId: cmd.userId, results });
    await publishEvent(cmd.userId, {
      type: "chat.send_result",
      userId: cmd.userId,
      requestId: cmd.requestId,
      results,
    });
  }

  private notReadyReason(p: Provider, controller?: ProviderController): string {
    if (!controller) return "Платформа не привязана";
    switch (p) {
      case "youtube":
        return "Нужна активная трансляция";
      case "donationalerts":
        return "DonationAlerts не поддерживает отправку в чат";
      case "kick":
        return "Нет активного соединения с чатом Kick";
      default:
        return "Нет активного соединения";
    }
  }

  async handleModerate(cmd: ModerateCommand): Promise<void> {
    const stream = this.streams.get(cmd.userId);
    const controller = stream?.controllers.get(cmd.provider);

    let results: DeliveryResult[];
    if (!controller?.isConnected) {
      results = [{ provider: cmd.provider, ok: false, error: "Нет активного соединения с платформой" }];
    } else {
      try {
        await controller.moderate(
          cmd.action,
          cmd.targetUserId,
          cmd.targetNickname ?? cmd.targetUserId,
          cmd.durationSeconds,
        );
        results = [{ provider: cmd.provider, ok: true }];
      } catch (err) {
        results = [
          { provider: cmd.provider, ok: false, error: err instanceof Error ? err.message : String(err) },
        ];
      }
    }

    await publishSendReply({ requestId: cmd.requestId, userId: cmd.userId, results });
    await publishEvent(cmd.userId, {
      type: "chat.send_result",
      userId: cmd.userId,
      requestId: cmd.requestId,
      results,
    });
  }

  private wire(controller: ProviderController): void {
    const userId = controller.userId;

    controller.on("status", (s) => {
      void publishEvent(userId, { type: "provider.status", userId, ...s });
    });
    controller.on("chat", (c) => {
      void publishEvent(userId, { type: "chat.message", userId, ...c });
    });
    controller.on("donation", (d) => {
      void publishEvent(userId, { type: "donation.alert", userId, ...d });
    });
    controller.on("error", (err) => this.logError(userId, controller.provider, err));
    controller.on("tokens-updated", (tokens) => {
      void publishTokenUpdated({
        userId,
        provider: controller.provider,
        encryptedAccessToken: encryptSecret(tokens.accessToken),
        encryptedRefreshToken: tokens.refreshToken ? encryptSecret(tokens.refreshToken) : null,
        expiresAt: tokens.expiresAt ? new Date(tokens.expiresAt).toISOString() : null,
      });
    });
  }

  private logError(userId: string, provider: Provider, err: unknown): void {
    const message = err instanceof Error ? err.message : String(err);
    logger.error({ err, userId, provider }, "Ошибка провайдера");
    void publishSystemError({
      service: "stream-worker",
      level: "ERROR",
      userId,
      routeOrSource: `provider:${provider}`,
      message,
      stackTrace: err instanceof Error ? (err.stack ?? null) : null,
      context: { provider },
      createdAt: new Date().toISOString(),
    });
  }

  private async stopStream(userId: string): Promise<void> {
    const stream = this.streams.get(userId);
    if (!stream) return;
    this.streams.delete(userId);
    await Promise.allSettled([...stream.controllers.values()].map((c) => c.stop()));
  }

  async shutdownAll(): Promise<void> {
    const ids = [...this.streams.keys()];
    await Promise.allSettled(ids.map((id) => this.stopStream(id)));
  }
}
