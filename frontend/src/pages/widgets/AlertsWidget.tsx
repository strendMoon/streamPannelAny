import { useEffect } from "react";
import { useParams } from "react-router-dom";
import { useObsSocket } from "../../hooks/useObsSocket";
import { useStreamStore } from "../../store/stream";
import { defaultEmbedSettings, useWidgetsStore } from "../../store/widgets";
import { PROVIDER_META } from "../../lib/providers";
import { embedContainerStyle, maybeStrip } from "../../lib/widgetEmbed";

const fmt = new Intl.NumberFormat("ru-RU", { style: "currency", currency: "RUB", maximumFractionDigits: 0 });

/** Внутреннее представление OBS-виджета алертов донатов. */
export function ObsAlertsView({ widgetId = "donation_feed" }: { widgetId?: string }) {
  const donations = useStreamStore((s) => s.donations);
  const donationSettings = useWidgetsStore((st) => st.donationSettings);
  const settings = useWidgetsStore((st) => st.embedSettings[widgetId]) ?? defaultEmbedSettings(widgetId);
  const style = embedContainerStyle(settings);
  const textShadow = "0 1px 2px rgba(0,0,0,0.85)";
  const justify = settings.textAlign === "center" ? "center" : settings.textAlign === "right" ? "flex-end" : "flex-start";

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
    <div style={{ ...style, gap: 12 }}>
      {donations.slice(-3).map((d, i) => (
        <div
          key={i}
          className="alert-in flex w-full items-center gap-3 rounded-xl border border-white/10 p-3"
          style={{ maxWidth: settings.width, justifyContent: justify }}
        >
          <div
            className="flex shrink-0 items-center justify-center rounded-full font-bold text-white"
            style={{
              background: PROVIDER_META[d.provider].color,
              width: Math.max(28, settings.fontSize * 2),
              height: Math.max(28, settings.fontSize * 2),
              fontSize: Math.max(10, settings.fontSize * 0.65),
            }}
          >
            {PROVIDER_META[d.provider].short}
          </div>
          <div className="min-w-0 flex-1" style={{ textAlign: settings.textAlign }}>
            {donationSettings.showName && (
              <p
                className="truncate font-bold"
                style={{ color: settings.nicknameColor, textShadow, fontSize: settings.fontSize }}
              >
                {maybeStrip(d.username, settings.showEmojis)}
              </p>
            )}
            {donationSettings.showMessage && d.message && (
              <p
                className="truncate opacity-80"
                style={{ color: settings.textColor, textShadow, fontSize: settings.fontSize * 0.75 }}
              >
                {maybeStrip(d.message, settings.showEmojis)}
              </p>
            )}
          </div>
          {donationSettings.showAmount && (
            <span
              className="shrink-0 font-extrabold"
              style={{
                color: donationSettings.accentColor,
                textShadow,
                fontSize: settings.fontSize * 1.1,
              }}
            >
              {fmt.format(d.amount)}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

/** Старый роут /widget/alerts/:obsToken. */
export function AlertsWidget() {
  const { obsToken } = useParams();
  useObsSocket(obsToken ?? "");
  return <ObsAlertsView widgetId="donation_feed" />;
}
