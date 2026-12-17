import { useEffect, useMemo, useState } from "react";
import { getLiveOverview, getLiveOverviewByToken } from "../../api/live";
import type { LiveOverview, RestreamProvider } from "../../types";
import { Badge } from "../ui";

const PROVIDER_LABEL: Record<RestreamProvider, string> = {
  twitch: "Twitch",
  youtube: "YouTube",
  kick: "Kick",
  vk_live: "VK Live",
};

function buildEmbedUrl(provider: RestreamProvider, channel: string): string | null {
  const ch = channel.trim();
  if (!ch) return null;
  switch (provider) {
    case "twitch": {
      const parent =
        typeof window !== "undefined" && window.location.hostname
          ? window.location.hostname
          : "localhost";
      return `https://player.twitch.tv/?channel=${encodeURIComponent(ch)}&parent=${encodeURIComponent(parent)}&autoplay=true&muted=true`;
    }
    case "youtube":
      return `https://www.youtube.com/embed/live_stream?channel=${encodeURIComponent(ch)}&autoplay=1&mute=1`;
    case "kick":
      return `https://player.kick.com/${encodeURIComponent(ch)}?autoplay=true&muted=true`;
    case "vk_live":
      return `https://live.vkvideo.ru/app/embed/${encodeURIComponent(ch)}?autoplay=true&muted=true`;
  }
}

/** Виджет предпросмотра трансляции на конкретной платформе (встроенный плеер платформы). */
export function PlatformPreview({
  provider,
  obsToken,
}: {
  provider: RestreamProvider;
  obsToken?: string;
}) {
  const [overview, setOverview] = useState<LiveOverview | null>(null);
  const label = PROVIDER_LABEL[provider];

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const data = obsToken ? await getLiveOverviewByToken(obsToken) : await getLiveOverview();
        if (!cancelled) setOverview(data);
      } catch {
        /* временная ошибка сети */
      }
    };
    void load();
    const timer = setInterval(() => void load(), 3000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [obsToken]);

  const platform = useMemo(
    () => overview?.platforms.find((p) => p.provider === provider) ?? null,
    [overview, provider],
  );

  const embedUrl =
    platform?.connected && platform.embedChannel ? buildEmbedUrl(provider, platform.embedChannel) : null;

  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      {embedUrl ? (
        <iframe
          key={embedUrl}
          src={embedUrl}
          title={`Предпросмотр трансляции ${label}`}
          className="absolute inset-0 h-full w-full border-0"
          allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
          allowFullScreen
          referrerPolicy="no-referrer-when-downgrade"
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-black/80 px-4 text-center">
          {!overview ? (
            <p className="text-xs text-text-secondary">Загрузка...</p>
          ) : !platform?.connected ? (
            <>
              <span className="text-2xl">🔌</span>
              <p className="text-sm font-medium text-text-primary">{label} не подключён</p>
              <p className="text-xs text-text-secondary">Привяжите платформу в Настройки → Профиль</p>
            </>
          ) : (
            <>
              <span className="text-2xl">📡</span>
              <p className="text-sm font-medium text-text-primary">Нет данных канала {label}</p>
              <p className="text-xs text-text-secondary">
                Нажмите «Обновить данные» в Настройки → Прямая трансляция
              </p>
            </>
          )}
        </div>
      )}

      {platform?.connected && (
        <div className="pointer-events-none absolute left-2 top-2 flex items-center gap-2">
          <Badge color={platform.live ? "green" : "gray"}>
            {platform.live ? "В эфире" : "Не в эфире"}
          </Badge>
          {platform.embedChannel && (
            <span className="rounded bg-black/65 px-1.5 py-0.5 text-[0.65rem] font-medium text-white">
              {label}
            </span>
          )}
        </div>
      )}
      {platform?.channelUrl && (
        <a
          href={platform.channelUrl}
          target="_blank"
          rel="noreferrer"
          className="absolute right-2 top-2 rounded bg-black/65 px-2 py-1 text-[0.65rem] font-medium text-white transition-colors hover:bg-black/85"
        >
          Открыть ↗
        </a>
      )}
    </div>
  );
}
