import { useEffect } from "react";
import { useParams } from "react-router-dom";
import type { Provider } from "../../types";
import { useObsSocket } from "../../hooks/useObsSocket";
import { useStreamStore } from "../../store/stream";
import { defaultEmbedSettings, useWidgetsStore } from "../../store/widgets";
import { PROVIDER_META } from "../../lib/providers";
import { embedContainerStyle, maybeStrip } from "../../lib/widgetEmbed";

/** Внутреннее представление OBS-виджета чата (используется и в старом, и в новом роуте). */
export function ObsChatView({ widgetId, provider }: { widgetId: string; provider?: Provider }) {
  const all = useStreamStore((s) => s.messages);
  const messages = provider ? all.filter((m) => m.provider === provider) : all;
  const settings = useWidgetsStore((s) => s.embedSettings[widgetId]) ?? defaultEmbedSettings(widgetId);
  const style = embedContainerStyle(settings);
  const textShadow = "0 1px 2px rgba(0,0,0,0.85)";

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
    <div style={style}>
      {messages.slice(-60).map((m, i) => (
        <div key={i} className="break-words py-0.5 leading-snug">
          {m.isSelf ? (
            <span className="mr-1 rounded bg-[#9146FF] px-1 text-[0.7em] font-bold text-white">ВЫ</span>
          ) : (
            <span
              className="mr-1 rounded px-1 text-[0.7em] font-bold text-white"
              style={{ background: PROVIDER_META[m.provider].color }}
            >
              {PROVIDER_META[m.provider].short}
            </span>
          )}
          <span
            className="font-semibold"
            style={{ color: settings.nicknameColor, textShadow }}
          >
            {maybeStrip(m.author.nickname, settings.showEmojis)}:{" "}
          </span>
          <span style={{ color: settings.textColor, textShadow }}>
            {maybeStrip(m.text, settings.showEmojis)}
          </span>
        </div>
      ))}
    </div>
  );
}

/** Старый роут /widget/chat/:obsToken — единый чат с настройками unified_chat. */
export function ChatWidget() {
  const { obsToken } = useParams();
  useObsSocket(obsToken ?? "");
  return <ObsChatView widgetId="unified_chat" />;
}
