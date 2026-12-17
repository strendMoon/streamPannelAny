import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { getLiveOverview, refreshLiveOverview, updateRestream } from "../../api/live";
import { extractError } from "../../lib/api";
import { notifySuccess } from "../../lib/notifications";
import type {
  LiveOverview,
  RestreamOverallStatus,
  RestreamProvider,
  RestreamTargetPatch,
  RestreamTargetStatusValue,
} from "../../types";
import { Badge, Button, Card, Input, Label, Spinner } from "../../components/ui";

interface Draft {
  streamKey: string;
  rtmpUrl: string;
  enabled: boolean;
  clearKey: boolean;
}

const PLATFORM_ACCENT: Record<RestreamProvider, string> = {
  twitch: "#9146FF",
  youtube: "#FF0000",
  kick: "#53FC18",
  vk_live: "#0077FF",
};

const PLATFORM_SHORT: Record<RestreamProvider, string> = {
  twitch: "TW",
  youtube: "YT",
  kick: "KK",
  vk_live: "VK",
};

function fmtNum(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  return new Intl.NumberFormat("ru-RU").format(n);
}

function fmtClock(totalSec: number): string {
  const sec = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return [h, m, s].map((v) => String(v).padStart(2, "0")).join(":");
}

function fmtDuration(startedAt: string | null): string {
  if (!startedAt) return "";
  const sec = Math.max(0, Math.floor((Date.now() - Date.parse(startedAt)) / 1000));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h} ч ${m} мин`;
  if (m > 0) return `${m} мин ${s} с`;
  return `${s} с`;
}

function overallMeta(status: RestreamOverallStatus): {
  color: "green" | "red" | "gray" | "amber";
  label: string;
} {
  switch (status) {
    case "unavailable":
      return { color: "red", label: "Недоступен" };
    case "idle":
      return { color: "gray", label: "Ожидание потока OBS" };
    case "no_targets":
      return { color: "amber", label: "Поток OBS получен — нет ключей" };
    case "connecting":
      return { color: "amber", label: "Подключение..." };
    case "active":
      return { color: "green", label: "Активный" };
    case "partial":
      return { color: "amber", label: "Частично активен" };
    case "error":
      return { color: "red", label: "Ошибка" };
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
      return { color: "gray", label: "Ожидание потока OBS" };
  }
}

function CopyField({ label, value }: { label: string; value: string }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      notifySuccess("Скопировано", label);
    } catch {
      /* clipboard может быть недоступен */
    }
  };
  return (
    <div>
      <Label>{label}</Label>
      <div className="flex gap-2">
        <Input
          readOnly
          value={value}
          className="border-border/70 bg-base/60 font-mono text-xs"
          onFocus={(e) => e.target.select()}
        />
        <Button variant="secondary" onClick={() => void copy()} className="shrink-0">
          Копировать
        </Button>
      </div>
    </div>
  );
}

export function LiveSettings() {
  const [data, setData] = useState<LiveOverview | null>(null);
  const [drafts, setDrafts] = useState<Partial<Record<RestreamProvider, Draft>>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const initialized = useRef(false);

  const initDrafts = (overview: LiveOverview) => {
    const next: Partial<Record<RestreamProvider, Draft>> = {};
    for (const t of overview.restream.targets) {
      next[t.provider] = {
        streamKey: "",
        rtmpUrl: t.rtmpUrl || t.defaultRtmpUrl,
        enabled: t.enabled,
        clearKey: false,
      };
    }
    setDrafts(next);
  };

  useEffect(() => {
    let cancelled = false;
    getLiveOverview()
      .then((d) => {
        if (cancelled) return;
        setData(d);
        if (!initialized.current) {
          initialized.current = true;
          initDrafts(d);
        }
        setError(null);
      })
      .catch((err) => {
        if (!cancelled) setError(extractError(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    // Периодическое обновление статусов рестрима (без сброса введённых полей)
    const timer = setInterval(() => {
      getLiveOverview()
        .then((d) => {
          if (!cancelled) setData(d);
        })
        .catch(() => {});
    }, 2500);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  const refreshPlatforms = async () => {
    setRefreshing(true);
    setError(null);
    try {
      const d = await refreshLiveOverview();
      setData(d);
      if (!initialized.current) {
        initialized.current = true;
        initDrafts(d);
      }
    } catch (err) {
      setError(extractError(err));
    } finally {
      setRefreshing(false);
    }
  };

  const setDraft = (provider: RestreamProvider, patch: Partial<Draft>) => {
    setDrafts((prev) => {
      const cur = prev[provider];
      if (!cur) return prev;
      return { ...prev, [provider]: { ...cur, ...patch } };
    });
  };

  const save = async () => {
    if (!data) return;
    const payload: Partial<Record<RestreamProvider, RestreamTargetPatch>> = {};
    for (const t of data.restream.targets) {
      const d = drafts[t.provider];
      if (!d) continue;
      const patch: RestreamTargetPatch = {};
      if (d.clearKey) {
        patch.streamKey = "";
      } else if (d.streamKey.trim()) {
        patch.streamKey = d.streamKey.trim();
      }
      const currentUrl = (t.rtmpUrl || t.defaultRtmpUrl).trim();
      if (d.rtmpUrl.trim() !== currentUrl) patch.rtmpUrl = d.rtmpUrl.trim();
      if (d.enabled !== t.enabled) patch.enabled = d.enabled;
      if (Object.keys(patch).length > 0) payload[t.provider] = patch;
    }

    if (Object.keys(payload).length === 0) {
      notifySuccess("Изменений нет", "Введите ключ потока или измените настройки");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const updated = await updateRestream(payload);
      setData(updated);
      initDrafts(updated);
      notifySuccess("Настройки рестрима сохранены");
    } catch (err) {
      setError(extractError(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-10">
        <Spinner />
      </div>
    );
  }

  if (!data) {
    return (
      <Card className="p-6">
        <p className="text-sm text-red-500">{error ?? "Не удалось загрузить данные"}</p>
        <Button className="mt-4" onClick={() => window.location.reload()}>
          Повторить
        </Button>
      </Card>
    );
  }

  const restream = data.restream;
  const overall = overallMeta(restream.status);
  const obsServer = restream.ingest.url.replace(/\/[^/]+$/, "");
  const obsKey = restream.ingest.url.split("/").pop() ?? "";
  const configuredCount = restream.targets.filter((t) => t.streamKeySet && t.enabled).length;
  const activeCount = restream.targets.filter((t) => t.status === "active").length;
  const outgoingKbps = activeCount > 1 ? activeCount * restream.ingest.bitrateKbps : 0;

  const obsCpu = data.obsMetrics.cpuUsage;
  const obsBitrate = data.obsMetrics.bitrateKbps;

  return (
    <div className="space-y-6">
      {/* Статусы трансляций на платформах */}
      <div>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-text-primary">Прямая трансляция</h1>
            <p className="mt-1 text-sm text-text-secondary">
              Статусы эфиров на подключённых платформах и локальный рестрим через OBS.
            </p>
          </div>
          <Button variant="secondary" onClick={() => void refreshPlatforms()} disabled={refreshing}>
            {refreshing ? "Обновление..." : "↻ Обновить данные"}
          </Button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {data.platforms.map((p) => {
            const color = PLATFORM_ACCENT[p.provider];
            return (
              <Card
                key={p.provider}
                className={`relative overflow-hidden p-4 transition-all ${
                  p.connected && p.live ? "border-green-500/40" : ""
                }`}
              >
                <div
                  className="pointer-events-none absolute inset-0 opacity-60"
                  style={{ background: `linear-gradient(135deg, ${color}1f, transparent 55%)` }}
                />
                <div className="relative">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-[0.65rem] font-bold text-white shadow-inner"
                        style={{ backgroundColor: color }}
                      >
                        {PLATFORM_SHORT[p.provider]}
                      </span>
                      <span className="font-semibold text-text-primary">{p.label}</span>
                    </div>
                    {!p.connected ? (
                      <Badge color="gray">Не подключено</Badge>
                    ) : p.live ? (
                      <Badge color="green">
                        <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-green-500" />
                        В эфире
                      </Badge>
                    ) : (
                      <Badge color="gray">Не в эфире</Badge>
                    )}
                  </div>

                  {p.connected ? (
                    <div className="mt-4">
                      <div className="grid grid-cols-2 gap-2">
                        <div className="rounded-lg border border-border/70 bg-panel/50 p-2.5">
                          <p className="text-[0.65rem] text-text-secondary">Зрители</p>
                          <p className="mt-0.5 text-base font-bold text-text-primary">{fmtNum(p.viewers)}</p>
                        </div>
                        <div className="rounded-lg border border-border/70 bg-panel/50 p-2.5">
                          <p className="text-[0.65rem] text-text-secondary">Подписчики</p>
                          <p className="mt-0.5 text-base font-bold text-text-primary">{fmtNum(p.subscribers)}</p>
                        </div>
                      </div>
                      {p.title && (
                        <p className="mt-3 line-clamp-2 text-xs text-text-secondary" title={p.title}>
                          {p.title}
                        </p>
                      )}
                      {p.category && <p className="mt-1 text-xs text-text-secondary">Категория: {p.category}</p>}
                      {p.channelUrl && (
                        <a
                          href={p.channelUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                        >
                          Открыть канал ↗
                        </a>
                      )}
                    </div>
                  ) : (
                    <div className="mt-4">
                      <p className="text-xs text-text-secondary">Платформа ещё не привязана к профилю.</p>
                      <Link
                        to="/settings/profile"
                        className="mt-2 inline-flex rounded-lg border border-border bg-panel px-3 py-1.5 text-xs font-medium text-text-primary transition-colors hover:border-accent/40"
                      >
                        Подключить в профиле
                      </Link>
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      </div>

      {/* Локальный рестрим */}
      <Card className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-panel text-lg">
              📡
            </span>
            <div>
              <h2 className="text-base font-semibold text-text-primary">Рестрим</h2>
              <p className="mt-1 max-w-3xl text-sm text-text-secondary">
                OBS отправляет поток на локальный приёмник StreamPanel, а сервис раздаёт его на платформы с
                заданными ключами потоков без перекодирования. Всё работает на вашем компьютере.
              </p>
            </div>
          </div>
          <Badge color={overall.color}>{overall.label}</Badge>
        </div>

        {!restream.available && (
          <div className="mt-4 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-400">
            Рестрим недоступен: {restream.error ?? "локальный RTMP-приёмник не запущен"}
          </div>
        )}
        {error && <p className="mt-3 text-sm text-red-500">{error}</p>}

        {/* Подключение OBS */}
        <div className="mt-5 rounded-xl border border-border bg-panel/30 p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-accent to-fuchsia-500 text-sm text-white">
                🎥
              </span>
              <h3 className="text-sm font-semibold text-text-primary">Поток из OBS</h3>
            </div>
            <Badge color={restream.ingest.active ? "green" : "gray"}>
              {restream.ingest.active
                ? `Поток получен${restream.ingest.startedAt ? ` · ${fmtDuration(restream.ingest.startedAt)}` : ""}`
                : "Поток не получен"}
            </Badge>
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            <CopyField label="Сервер (настраиваемый сервис)" value={obsServer} />
            <CopyField label="Ключ потока OBS" value={obsKey} />
          </div>

          {restream.ingest.active && (
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              <div className="rounded-lg border border-border/70 bg-surface/60 p-2.5">
                <p className="text-[0.65rem] text-text-secondary">Разрешение</p>
                <p className="mt-0.5 font-mono text-sm font-semibold text-text-primary">
                  {restream.ingest.width > 0 ? `${restream.ingest.width}×${restream.ingest.height}` : "—"}
                </p>
              </div>
              <div className="rounded-lg border border-border/70 bg-surface/60 p-2.5">
                <p className="text-[0.65rem] text-text-secondary">FPS</p>
                <p className="mt-0.5 font-mono text-sm font-semibold text-text-primary">
                  {restream.ingest.fps > 0 ? Math.round(restream.ingest.fps) : "—"}
                </p>
              </div>
              <div className="rounded-lg border border-border/70 bg-surface/60 p-2.5">
                <p className="text-[0.65rem] text-text-secondary">Битрейт потока</p>
                <p className="mt-0.5 font-mono text-sm font-semibold text-text-primary">
                  {restream.ingest.bitrateKbps > 0 ? `${restream.ingest.bitrateKbps} кбит/с` : "—"}
                </p>
              </div>
              <div className="rounded-lg border border-border/70 bg-surface/60 p-2.5">
                <p className="text-[0.65rem] text-text-secondary">ЦП OBS</p>
                <p className="mt-0.5 font-mono text-sm font-semibold text-text-primary">
                  {obsCpu !== null ? `${obsCpu.toFixed(1)}%` : "—"}
                </p>
              </div>
              <div className="rounded-lg border border-border/70 bg-surface/60 p-2.5">
                <p className="text-[0.65rem] text-text-secondary">Битрейт OBS</p>
                <p className="mt-0.5 font-mono text-sm font-semibold text-text-primary">
                  {obsBitrate !== null ? `${obsBitrate} кбит/с` : "—"}
                </p>
              </div>
              <div className="rounded-lg border border-border/70 bg-surface/60 p-2.5">
                <p className="text-[0.65rem] text-text-secondary">FPS OBS</p>
                <p className="mt-0.5 font-mono text-sm font-semibold text-text-primary">
                  {data.obsMetrics.fps !== null ? data.obsMetrics.fps.toFixed(1) : "—"}
                </p>
              </div>
              <div className="rounded-lg border border-border/70 bg-surface/60 p-2.5">
                <p className="text-[0.65rem] text-text-secondary">Время трансляции</p>
                <p className="mt-0.5 font-mono text-sm font-semibold text-text-primary">
                  {data.obsMetrics.durationSec !== null ? fmtClock(data.obsMetrics.durationSec) : "—"}
                </p>
              </div>
              <div className="col-span-2 flex items-center justify-between rounded-lg border border-border/70 bg-surface/60 p-2.5 sm:col-span-1">
                <p className="text-[0.65rem] text-text-secondary">Платформ активно</p>
                <p className="font-mono text-sm font-semibold text-text-primary">
                  {activeCount}/{configuredCount}
                </p>
              </div>
            </div>
          )}

          {outgoingKbps > 0 && (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-500">
              <span className="shrink-0">⚠️</span>
              <p>
                Исходящий трафик на платформы: <b>~{outgoingKbps} кбит/с</b> ({activeCount} ×{" "}
                {restream.ingest.bitrateKbps} кбит/с). Скорость отдачи интернета должна быть с запасом не меньше
                этой величины — иначе платформы сообщают о нестабильном соединении и обрывают эфир. При нехватке
                скорости снизьте битрейт в OBS (например, до 3500–4500 кбит/с).
              </p>
            </div>
          )}

          <div className="mt-4 space-y-1.5 rounded-lg border border-border/60 bg-surface/40 p-3 text-xs text-text-secondary">
            <p>
              <span className="font-medium text-text-primary">Настройка OBS:</span> OBS Studio → Настройки →
              Вещание → Сервис «Настраиваемый»: сервер и ключ потока из полей выше. После «Начать трансляцию» в
              OBS рестрим запустится автоматически на включённые платформы.
            </p>
            <p>
              <span className="font-medium text-text-primary">Требования Twitch и Kick:</span> H.264 (x264) + AAC,
              режим CBR, до 8000 кбит/с, до 1080p60, аудио 48 кГц стерео. На macOS выберите в OBS кодировщик x264,
              а не Apple VT (VideoToolbox) — Kick не принимает VBR-поток. Если платформа не принимает поток без
              ошибки OBS, проверьте VPN/доступ к ingest-серверу Kick.
            </p>
          </div>
        </div>

        {/* Ключи платформ */}
        <div className="mt-6">
          <h3 className="mb-3 text-sm font-semibold text-text-primary">Платформы рестрима</h3>
          <div className="grid gap-4 lg:grid-cols-2">
            {restream.targets.map((t) => {
              const d = drafts[t.provider];
              const meta = targetMeta(t.status);
              if (!d) return null;
              const color = PLATFORM_ACCENT[t.provider];
              return (
                <div
                  key={t.provider}
                  className={`relative overflow-hidden rounded-xl border p-4 transition-all ${
                    t.status === "active"
                      ? "border-green-500/35"
                      : t.status === "error"
                        ? "border-red-500/35"
                        : "border-border"
                  } bg-panel/30`}
                >
                  <div
                    className="pointer-events-none absolute inset-0 opacity-50"
                    style={{ background: `linear-gradient(135deg, ${color}14, transparent 50%)` }}
                  />
                  <div className="relative">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-[0.65rem] font-bold text-white shadow-inner"
                          style={{ backgroundColor: color }}
                        >
                          {PLATFORM_SHORT[t.provider]}
                        </span>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-text-primary">{t.label}</span>
                            {t.streamKeySet && !d.clearKey && (
                              <span className="rounded bg-panel px-1.5 py-0.5 text-[0.65rem] text-text-secondary">
                                ••••{t.streamKeyTail ?? "••••"}
                              </span>
                            )}
                          </div>
                          <p className="text-[0.7rem] text-text-secondary">
                            Битрейт:{" "}
                            <span className="font-mono text-text-primary">
                              {t.status === "active" && restream.ingest.bitrateKbps > 0
                                ? `${restream.ingest.bitrateKbps} кбит/с`
                                : "—"}
                            </span>
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="flex cursor-pointer items-center gap-1.5 text-xs text-text-secondary">
                          <input
                            type="checkbox"
                            checked={d.enabled}
                            onChange={(e) => setDraft(t.provider, { enabled: e.target.checked })}
                            className="h-4 w-4 rounded border-border accent-[#9146FF]"
                          />
                          Включено
                        </label>
                        <Badge color={meta.color}>{meta.label}</Badge>
                      </div>
                    </div>

                    <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto]">
                      <div>
                        <Label htmlFor={`restream-key-${t.provider}`}>Ключ потока (необязательно)</Label>
                        <Input
                          id={`restream-key-${t.provider}`}
                          type="password"
                          autoComplete="off"
                          value={d.streamKey}
                          onChange={(e) => setDraft(t.provider, { streamKey: e.target.value, clearKey: false })}
                          placeholder={
                            d.clearKey
                              ? "Ключ будет удалён после сохранения"
                              : t.streamKeySet
                                ? "Ключ сохранён — оставьте пустым, чтобы не менять"
                                : "Ключ потока (необязательно)"
                          }
                        />
                      </div>
                      {t.streamKeySet && !d.clearKey && (
                        <div className="flex items-end">
                          <Button
                            variant="ghost"
                            onClick={() => setDraft(t.provider, { clearKey: true, streamKey: "" })}
                            className="border border-border"
                          >
                            Удалить ключ
                          </Button>
                        </div>
                      )}
                      {d.clearKey && (
                        <div className="flex items-end">
                          <Button
                            variant="ghost"
                            onClick={() => setDraft(t.provider, { clearKey: false })}
                            className="border border-border"
                          >
                            Отменить
                          </Button>
                        </div>
                      )}
                    </div>

                    <details className="mt-3" open={t.provider === "vk_live" && !t.defaultRtmpUrl}>
                      <summary className="cursor-pointer text-xs text-text-secondary hover:text-text-primary">
                        RTMP-сервер: {d.rtmpUrl || "не задан"}
                      </summary>
                      <div className="mt-2">
                        <Label htmlFor={`restream-url-${t.provider}`}>
                          RTMP-адрес сервера {t.requiresRtmpUrl ? "(обязателен для VK Video Live)" : ""}
                        </Label>
                        <Input
                          id={`restream-url-${t.provider}`}
                          value={d.rtmpUrl}
                          onChange={(e) => setDraft(t.provider, { rtmpUrl: e.target.value })}
                          placeholder={t.defaultRtmpUrl || "rtmp://..."}
                        />
                        {t.defaultRtmpUrl && (
                          <p className="mt-1 text-xs text-text-secondary">
                            По умолчанию: <span className="font-mono">{t.defaultRtmpUrl}</span>
                          </p>
                        )}
                      </div>
                    </details>

                    {t.provider === "kick" && (
                      <p className="mt-2 text-xs text-text-secondary">
                        Ключ Kick можно подтягивать автоматически: в «Профиле» отвяжите и заново привяжите Kick
                        (разрешите «Читать ключ трансляции»), после чего нажимайте «Обновить данные» — актуальный
                        ключ сохранится сам.
                      </p>
                    )}
                    {t.error && (
                      <p className="mt-2 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-xs text-red-400">
                        Ошибка: {t.error}
                      </p>
                    )}
                    {t.restarts > 0 && t.status === "error" && (
                      <p className="mt-1 text-xs text-text-secondary">
                        Перезапусков: {t.restarts} — сервис автоматически повторит подключение.
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-border pt-4">
          <Button onClick={() => void save()} disabled={saving || !restream.available}>
            {saving ? "Сохранение..." : "Сохранить настройки рестрима"}
          </Button>
          <span className="text-xs text-text-secondary">
            Ключи потоков хранятся в зашифрованном виде и используются только локально.
          </span>
        </div>
      </Card>
    </div>
  );
}
