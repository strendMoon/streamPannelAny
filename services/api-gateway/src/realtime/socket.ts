import type { Server } from "socket.io";
import { logger } from "../lib/logger.js";
import { prisma } from "../lib/prisma.js";
import { verifyAccessToken } from "../lib/tokens.js";
import { getSession } from "../lib/session.js";
import { resolveUserBan } from "../lib/user-status.js";
import { initBus, subscribeUser, unsubscribeUser, getChatHistory, getDonationHistory } from "./bus.js";
import { startStreamForUser, stopStreamForUser } from "./commands.js";
import { listUndelivered, markDelivered } from "../modules/notifications/notifications.service.js";
import { getWidgetSettings } from "../modules/widgets/widgets.service.js";

function roomSize(io: Server, userId: string): number {
  return io.sockets.adapter.rooms.get(`user:${userId}`)?.size ?? 0;
}

/**
 * Настраивает Socket.io-шлюз на уже созданном `Server`.
 * Авторизация: JWT (полный доступ) либо obsWidgetToken (read-only OBS-виджет).
 * Комнаты — `user:{userId}`; события из stream-worker ретранслируются через bus.
 */
export function attachSocketServer(io: Server): void {
  initBus(io);

  io.use(async (socket, next) => {
    try {
      const auth = (socket.handshake.auth ?? {}) as { token?: string; obsToken?: string };
      const token =
        auth.token ?? (typeof socket.handshake.query.token === "string" ? socket.handshake.query.token : undefined);

      if (token) {
        const payload = verifyAccessToken(token);
        const session = await getSession(payload.sid);
        if (!session || session.userId !== payload.sub) return next(new Error("unauthorized"));

        const user = await prisma.user.findUnique({ where: { id: payload.sub } });
        if (!user) return next(new Error("unauthorized"));

        const ban = await resolveUserBan(user);
        if (ban.banned) return next(new Error("banned"));

        socket.data.userId = user.id;
        socket.data.readOnly = false;
        return next();
      }

      const obsToken =
        auth.obsToken ?? (typeof socket.handshake.query.obsToken === "string" ? socket.handshake.query.obsToken : undefined);
      if (obsToken) {
        const user = await prisma.user.findUnique({ where: { obsWidgetToken: obsToken } });
        if (!user) return next(new Error("unauthorized"));

        socket.data.userId = user.id;
        socket.data.readOnly = true;
        return next();
      }

      return next(new Error("unauthorized"));
    } catch {
      return next(new Error("unauthorized"));
    }
  });

  io.on("connection", (socket) => {
    const userId = socket.data.userId as string;
    const readOnly = socket.data.readOnly as boolean;

    void socket.join(`user:${userId}`);
    subscribeUser(userId);

    // Первый сокет (дашборд ИЛИ OBS-виджет) запускает сбор событий в воркере.
    // Раньше виджет (readOnly) не запускал пайплайн — и после авторизации виджет
    // оставался пустым, пока стример не откроет дашборд. Теперь OBS-источник тоже
    // держит пайплайн активным, чтобы виджет показывал новые сообщения/донаты.
    if (roomSize(io, userId) === 1) {
      startStreamForUser(userId).catch((err) =>
        logger.error({ err, userId }, "Не удалось запустить stream"),
      );
    }

    // Отдаём историю последних сообщений и донатов новому сокету (виджет/чат не пустуют).
    Promise.all([getChatHistory(userId), getDonationHistory(userId)])
      .then(([messages, donations]) => socket.emit("stream:history", { messages, donations }))
      .catch(() => {});

    // Настройки виджетов (для OBS-виджета DonationAlerts и др.)
    getWidgetSettings(userId)
      .then((settings) => socket.emit("widget:settings", settings))
      .catch(() => {});

    // Непрочитанные уведомления — только дашборду (не OBS-виджету).
    // Офлайн-пользователь получает накопленные уведомления при входе.
    // Показываем только ещё не доставленные (delivered=false), чтобы тосты
    // не дублировались при каждом обновлении страницы.
    if (!readOnly) {
      listUndelivered(userId)
        .then((notifications) => {
          for (const n of notifications) socket.emit("notification", n);
          return markDelivered(
            userId,
            notifications.map((n) => n.id),
          );
        })
        .catch(() => {});
    }

    socket.on("disconnect", () => {
      if (roomSize(io, userId) === 0) {
        unsubscribeUser(userId);
        stopStreamForUser(userId).catch(() => {});
      }
    });
  });
}
