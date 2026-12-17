import { getRedis } from "./client.js";
import { publishSystemError } from "./publisher.js";
import { CHANNELS, type StreamCommand } from "../lib/contracts.js";
import { logger } from "../lib/logger.js";
import type { StreamManager } from "../worker/stream-manager.js";

/** Подписчик на канал команд `stream:commands` (api-gateway -> worker). */
export function startCommandSubscriber(manager: StreamManager): void {
  const sub = getRedis().duplicate();

  sub.on("message", (channel, message) => {
    if (channel !== CHANNELS.COMMANDS) return;
    let cmd: StreamCommand;
    try {
      cmd = JSON.parse(message) as StreamCommand;
    } catch {
      return;
    }
    void handleCommand(cmd, manager);
  });

  sub.on("error", (err) => logger.error({ err }, "subscriber error"));
  void sub.subscribe(CHANNELS.COMMANDS);
}

async function handleCommand(cmd: StreamCommand, manager: StreamManager): Promise<void> {
  try {
    if (cmd.type === "stream:start") await manager.handleStart(cmd);
    else if (cmd.type === "stream:stop") await manager.handleStop(cmd);
    else if (cmd.type === "chat:send") await manager.handleChatSend(cmd);
    else if (cmd.type === "chat:moderate") await manager.handleModerate(cmd);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.error({ err, cmd: cmd.type }, "Ошибка обработки команды");
    await publishSystemError({
      service: "stream-worker",
      level: "ERROR",
      userId: "userId" in cmd ? cmd.userId : null,
      routeOrSource: `command:${cmd.type}`,
      message,
      stackTrace: err instanceof Error ? (err.stack ?? null) : null,
      createdAt: new Date().toISOString(),
    });
  }
}
