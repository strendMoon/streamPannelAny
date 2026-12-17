import { useEffect } from "react";
import { useParams } from "react-router-dom";
import type { Provider } from "../../types";
import { useObsSocket } from "../../hooks/useObsSocket";
import { defaultEmbedSettings, useWidgetsStore } from "../../store/widgets";
import { embedContainerStyle } from "../../lib/widgetEmbed";
import { ObsChatView } from "./ChatWidget";
import { ObsAlertsView } from "./AlertsWidget";
import { ControlPanel } from "../../components/workshop/ControlPanel";
import { ObsPreview } from "../../components/workshop/ObsPreview";
import { PlatformPreview } from "../../components/workshop/PlatformPreview";
import type { RestreamProvider } from "../../types";

const CHAT_WIDGETS: Record<string, Provider | undefined> = {
  unified_chat: undefined,
  chat_vk_live: "vk_live",
  chat_youtube: "youtube",
  chat_twitch: "twitch",
  chat_kick: "kick",
};

const PREVIEW_WIDGETS: Record<string, RestreamProvider> = {
  preview_twitch: "twitch",
  preview_youtube: "youtube",
  preview_kick: "kick",
  preview_vk_live: "vk_live",
};

function PreviewEmbedView({ widgetId, obsToken }: { widgetId: string; obsToken?: string }) {
  const settings = useWidgetsStore((s) => s.embedSettings[widgetId]) ?? defaultEmbedSettings(widgetId);
  const provider = PREVIEW_WIDGETS[widgetId];
  return (
    <div style={{ ...embedContainerStyle(settings), padding: 0 }}>
      {widgetId === "preview_obs" ? (
        <ObsPreview obsToken={obsToken} />
      ) : (
        <PlatformPreview provider={provider} obsToken={obsToken} />
      )}
    </div>
  );
}

function ObsControlPanelView({ obsToken }: { obsToken?: string }) {
  const settings = useWidgetsStore((s) => s.embedSettings.control_panel) ?? defaultEmbedSettings("control_panel");
  useEffect(() => {
    const prev = document.body.style.background;
    document.body.style.background = "transparent";
    document.documentElement.style.background = "transparent";
    return () => {
      document.body.style.background = prev;
      document.documentElement.style.background = "";
    };
  }, []);
  return (
    <div style={{ ...embedContainerStyle(settings), padding: 0 }}>
      <ControlPanel obsToken={obsToken} />
    </div>
  );
}

/** Универсальный OBS-виджет: /widget/<widgetId>/<obsToken> */
export function EmbedWidgetPage() {
  const { widgetId = "", obsToken } = useParams();
  useObsSocket(obsToken ?? "");

  useEffect(() => {
    const prev = document.body.style.background;
    document.body.style.background = "transparent";
    document.documentElement.style.background = "transparent";
    return () => {
      document.body.style.background = prev;
      document.documentElement.style.background = "";
    };
  }, []);

  if (widgetId === "preview_obs" || widgetId in PREVIEW_WIDGETS) {
    return <PreviewEmbedView widgetId={widgetId} obsToken={obsToken} />;
  }
  if (widgetId === "donation_feed") return <ObsAlertsView widgetId="donation_feed" />;
  if (widgetId === "control_panel") return <ObsControlPanelView obsToken={obsToken} />;
  if (widgetId in CHAT_WIDGETS) {
    return <ObsChatView widgetId={widgetId} provider={CHAT_WIDGETS[widgetId]} />;
  }
  return (
    <div style={{ padding: 16, color: "#fff", fontFamily: "sans-serif" }}>
      Неизвестный виджет: {widgetId}
    </div>
  );
}
