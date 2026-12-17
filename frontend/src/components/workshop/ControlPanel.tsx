import { useEffect, useState } from "react";
import { getLiveOverview, getLiveOverviewByToken } from "../../api/live";
import { extractError } from "../../lib/api";
import { PROVIDER_META } from "../../lib/providers";
import type { LiveOverview, RestreamOverallStatus, RestreamTargetStatusValue } from "../../types";
import { Badge } from "../ui";

function overallMeta(status: RestreamOverallStatus): {
  color: "green" | "red" | "gray" | "amber";
  label: string;
} {
  switch (status) {
    case "active":
      return { color: "green", label: "Активный" };
    case "partial":
      return { color: "amber", label: "Частично активен" };
    case "connecting":
      return { color: "amber", label: "Подключение..." };
    case "error":
      return { color: "red", label: "Ошибка" };
    case "no_targets":
      return { color: "amber", label: "Нет ключей платформ" };
    case "unavailable":
      return { color: "red", label: "Недоступен" };
    case "idle":
      return { color: "gray", label: "Ожидание потока OBS" };
  }
}

function targetMeta(status: RestreamTargetStatusValue): {
  color: "green" | "red" | "gray" | "amber";
  label: string;
} {
  switch (status) {
    case "active":
      return { color: "green", label: "Активный" };
    case "connecting":
      return { color: "amber", label: "Подключение..." };
    case "error":
      return { color: "red", label: "Ошибка" };
    case "disabled":
      return { color: "gray", label: "Отключено" };
    case "no_key":
      return { color: "gray", label: "Ключ не задан" };
    case "idle":
      return { color: "gray", label: "Ожидание OBS" };
  }
}

function fmtDuration(totalSec: number): string {
  const sec = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return [h, m, s].map((v) => String(v).padStart(2, "0")).join(":");
}

/** Статусы трансляции: эфиры платформ, состояние рестрима и передаваемый битрейт по каждому сервису. */
export function ControlPanel({ obsToken }: { obsToken?: string }) {
  const [data, setData] = useState<LiveOverview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const overview = obsToken ? await getLiveOverviewByToken(obsToken) : await getLiveOverview();
        if (cancelled) return;
        setData(overview);
        setError(null);
      } catch (err) {
        if (!cancelled) setError(extractError(err));
      }
    };
    void load();
    const timer = setInterval(() => void load(), 2000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [obsToken]);

  if (!data) {
    return (
      <div className="flex h-full items-center justify-center p-3 text-xs text-text-secondary">
        {error ? `Нет данных: ${error}` : "Загрузка статусов..."}
      </div>
    );
  }

  const { restream, platforms } = data;
  const overall = overallMeta(restream.status);
  const platformBy = new Map(platforms.map((p) => [p.provider, p]));
  const ingestBitrate = restream.ingest.bitrateKbps;

  return (
    <div className="flex h-full flex-col gap-2 overflow-y-auto p-2 text-xs">
      <div className="flex items-center justify-between gap-2 rounded border border-border bg-panel px-2 py-1.5">
        <div className="min-w-0">
          <p className="text-[0.65rem] text-text-secondary">Рестрим</p>
          <Badge color={overall.color}>{overall.label}</Badge>
        </div>
        <div className="text-right">
          <p className="text-[0.65rem] text-text-secondary">Поток OBS</p>
          <p className="font-mono text-xs font-semibold text-text-primary">
            {restream.ingest.active ? `${ingestBitrate} кбит/с` : "нет"}
          </p>
        </div>
      </div>

      {/* Метрики OBS (OBS WebSocket) */}
      <div className="rounded border border-border bg-panel px-2 py-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[0.65rem] text-text-secondary">Метрики OBS</span>
          <Badge color={data.obsMetrics.connected ? "green" : "gray"}>
            {data.obsMetrics.connected ? "WebSocket" : "Нет связи"}
          </Badge>
        </div>
        <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1">
          <span className="text-[0.7rem] text-text-secondary">
            ЦП:{" "}
            <span className="font-mono font-semibold text-text-primary">
              {data.obsMetrics.cpuUsage !== null ? `${data.obsMetrics.cpuUsage.toFixed(1)}%` : "—"}
            </span>
          </span>
          <span className="text-[0.7rem] text-text-secondary">
            FPS:{" "}
            <span className="font-mono font-semibold text-text-primary">
              {data.obsMetrics.fps !== null ? data.obsMetrics.fps.toFixed(1) : "—"}
            </span>
          </span>
          <span className="text-[0.7rem] text-text-secondary">
            Битрейт OBS:{" "}
            <span className="font-mono font-semibold text-text-primary">
              {data.obsMetrics.bitrateKbps !== null ? `${data.obsMetrics.bitrateKbps} кбит/с` : "—"}
            </span>
          </span>
          <span className="text-[0.7rem] text-text-secondary">
            Время:{" "}
            <span className="font-mono font-semibold text-text-primary">
              {data.obsMetrics.durationSec !== null
                ? fmtDuration(data.obsMetrics.durationSec)
                : "—"}
            </span>
          </span>
        </div>
        {!data.obsMetrics.connected && (
          <p className="mt-1 text-[0.65rem] leading-snug text-text-secondary">
            {data.obsMetrics.error ?? "Включите WebSocket в OBS: Сервис → Настройки сервера WebSocket"}
          </p>
        )}
      </div>

      {restream.targets.map((t) => {
        const platform = platformBy.get(t.provider);
        const meta = targetMeta(t.status);
        const bitrate = t.status === "active" ? ingestBitrate : null;
        return (
          <div key={t.provider} className="rounded border border-border bg-panel px-2 py-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <span
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-[0.55rem] font-bold text-white"
                  style={{ background: PROVIDER_META[t.provider].color }}
                >
                  {PROVIDER_META[t.provider].short}
                </span>
                <span className="truncate font-semibold text-text-primary">{t.label}</span>
              </div>
              <Badge color={meta.color}>{meta.label}</Badge>
            </div>
            <div className="mt-1 flex items-center justify-between gap-2 text-[0.7rem] text-text-secondary">
              <span>
                {!platform?.connected
                  ? "Не подключён"
                  : platform.live
                    ? "Эфир: в эфире"
                    : "Эфир: не в эфире"}
              </span>
              <span className="font-mono text-text-primary">
                {bitrate !== null ? `${bitrate} кбит/с` : "—"}
              </span>
            </div>
            {t.error && (
              <p className="mt-1 truncate text-[0.65rem] text-red-400" title={t.error}>
                {t.error}
              </p>
            )}
          </div>
        );
      })}

      {error && <p className="text-[0.65rem] text-red-400">{error}</p>}
    </div>
  );
}
