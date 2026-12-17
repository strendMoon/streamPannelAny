import { useEffect, useRef, useState } from "react";
import mpegts from "mpegts.js";
import { getLiveOverview, getLiveOverviewByToken } from "../../api/live";
import type { LiveOverview } from "../../types";

function destroyPlayer(player: ReturnType<typeof mpegts.createPlayer> | null, video: HTMLVideoElement | null) {
  if (!player) return;
  try {
    player.pause();
    player.unload();
    player.detachMediaElement();
    player.destroy();
  } catch {
    /* ignore */
  }
  if (video) {
    try {
      video.removeAttribute("src");
      video.load();
    } catch {
      /* ignore */
    }
  }
}

/** Виджет предпросмотра локального потока, который OBS отправляет в StreamPanel. */
export function ObsPreview({ obsToken }: { obsToken?: string }) {
  const [overview, setOverview] = useState<LiveOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const playerRef = useRef<ReturnType<typeof mpegts.createPlayer> | null>(null);
  const urlRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const data = obsToken ? await getLiveOverviewByToken(obsToken) : await getLiveOverview();
        if (!cancelled) {
          setOverview(data);
          setError(null);
        }
      } catch {
        /* временная ошибка сети — оставляем последний кадр */
      }
    };
    void load();
    const timer = setInterval(() => void load(), 2000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [obsToken]);

  const active = overview?.restream.ingest.active ?? false;
  const previewUrl = overview?.restream.ingest.previewUrl ?? null;
  const bitrate = overview?.restream.ingest.bitrateKbps ?? 0;

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (!active || !previewUrl) {
      destroyPlayer(playerRef.current, video);
      playerRef.current = null;
      urlRef.current = null;
      return;
    }
    if (urlRef.current === previewUrl && playerRef.current) return;

    destroyPlayer(playerRef.current, video);
    playerRef.current = null;
    urlRef.current = previewUrl;

    if (!mpegts.isSupported()) {
      setError("Браузер не поддерживает воспроизведение FLV (MSE)");
      return;
    }

    try {
      const player = mpegts.createPlayer(
        { type: "flv", isLive: true, url: previewUrl },
        {
          enableWorker: true,
          enableStashBuffer: false,
          liveBufferLatencyChasing: true,
          liveBufferLatencyMaxLatency: 3.0,
          liveBufferLatencyMinRemain: 0.5,
        },
      );
      player.attachMediaElement(video);
      player.on(mpegts.Events.ERROR, (_type, detail) => {
        setError(`Ошибка воспроизведения: ${detail}`);
      });
      player.load();
      void video.play().catch(() => {});
      playerRef.current = player;
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось запустить плеер");
    }

    return () => {
      destroyPlayer(playerRef.current, video);
      playerRef.current = null;
      urlRef.current = null;
    };
  }, [active, previewUrl]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      <video ref={videoRef} className="h-full w-full object-contain" muted playsInline controls />
      {!overview && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/70 text-xs text-text-secondary">
          Загрузка...
        </div>
      )}
      {overview && !active && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/80 px-4 text-center">
          <span className="text-2xl">🎥</span>
          <p className="text-sm font-medium text-text-primary">Поток OBS не получен</p>
          <p className="text-xs text-text-secondary">
            Запустите трансляцию в OBS — здесь появится предпросмотр того, что уходит на платформы.
          </p>
        </div>
      )}
      {overview && active && !previewUrl && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/80 px-4 text-center">
          <span className="text-2xl">⚠️</span>
          <p className="text-sm font-medium text-text-primary">Предпросмотр недоступен</p>
          <p className="text-xs text-text-secondary">
            HTTP-порт предпросмотра занят — измените PREVIEW_HTTP_PORT в .env и перезапустите api-gateway.
          </p>
        </div>
      )}
      {active && !error && (
        <div className="pointer-events-none absolute left-2 top-2 flex items-center gap-2 rounded bg-black/65 px-2 py-1 text-[0.65rem] font-semibold text-white">
          <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-red-500" />
          OBS
          {bitrate > 0 && <span className="font-mono font-normal opacity-80">{bitrate} кбит/с</span>}
        </div>
      )}
      {error && (
        <div className="absolute bottom-2 left-2 right-2 rounded bg-black/80 px-2 py-1 text-[0.65rem] text-red-400">
          {error}
        </div>
      )}
    </div>
  );
}
