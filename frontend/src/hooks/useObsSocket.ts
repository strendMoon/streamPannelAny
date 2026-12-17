import { useEffect } from "react";
import { io } from "socket.io-client";
import { config } from "../config";
import { handleStreamEvent, handleStreamHistory } from "../lib/stream-events";
import { useWidgetsStore } from "../store/widgets";
import type { DonationAlertsSettings, WidgetEmbedSettings } from "../types";

/** Подключение к Socket.io в режиме read-only (OBS-виджеты по obsWidgetToken). */
export function useObsSocket(obsToken: string): void {
  useEffect(() => {
    if (!obsToken) return;
    const socket = io(config.apiUrl, {
      auth: { obsToken },
      transports: ["websocket", "polling"],
    });

    socket.on("stream:event", handleStreamEvent);
    socket.on("stream:history", handleStreamHistory);
    socket.on(
      "widget:settings",
      (data: { donationalerts?: DonationAlertsSettings; widgets?: Record<string, WidgetEmbedSettings> }) => {
        if (data?.donationalerts) useWidgetsStore.getState().setDonationSettings(data.donationalerts);
        if (data?.widgets) useWidgetsStore.getState().setEmbedSettings(data.widgets);
      },
    );

    return () => {
      socket.disconnect();
    };
  }, [obsToken]);
}
