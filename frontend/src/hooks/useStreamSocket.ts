import { useEffect } from "react";
import { io } from "socket.io-client";
import { useAuthStore } from "../store/auth";
import { useStreamStore } from "../store/stream";
import { config } from "../config";
import { handleStreamEvent, handleStreamHistory } from "../lib/stream-events";
import { handleNotification } from "../lib/notifications";

/** Подключение к Socket.io-шлюзу (полный доступ по JWT). Возвращает статус подключения. */
export function useStreamSocket(): boolean {
  const token = useAuthStore((s) => s.accessToken);
  const connected = useStreamStore((s) => s.connected);

  useEffect(() => {
    if (!token) return;
    const socket = io(config.apiUrl, {
      auth: { token },
      transports: ["websocket", "polling"],
    });

    socket.on("connect", () => useStreamStore.getState().setConnected(true));
    socket.on("disconnect", () => useStreamStore.getState().setConnected(false));
    socket.on("stream:event", handleStreamEvent);
    socket.on("stream:history", handleStreamHistory);
    socket.on("notification", handleNotification);

    return () => {
      socket.disconnect();
      useStreamStore.getState().setConnected(false);
    };
  }, [token]);

  return connected;
}
