import { useEffect, useRef, useState } from "react";
import type { WidgetEmbedSettings } from "../../types";
import { getWidgetEmbedSettings, updateWidgetEmbedSettings } from "../../api/widgets";
import { extractError } from "../../lib/api";
import { notifySuccess } from "../../lib/notifications";
import { Button, Input, Label, Modal, Spinner } from "../ui";

const PALETTE = [
  "#ffffff",
  "#000000",
  "#ef4444",
  "#f97316",
  "#f59e0b",
  "#22c55e",
  "#14b8a6",
  "#3b82f6",
  "#a855f7",
  "#ec4899",
];

function ColorControl({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div>
      <Label>{label}</Label>
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-9 w-12 cursor-pointer rounded border border-border bg-panel"
        />
        <span className="w-20 font-mono text-xs text-text-secondary">{value}</span>
        <div className="flex flex-wrap gap-1.5">
          {PALETTE.map((c) => (
            <button
              key={c}
              type="button"
              title={c}
              onClick={() => onChange(c)}
              className={`h-5 w-5 rounded-full border ${
                value.toLowerCase() === c ? "border-text-primary ring-2 ring-accent" : "border-border"
              }`}
              style={{ background: c }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function AlignButton({
  active,
  children,
  onClick,
}: {
  active: boolean;
  children: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded border px-2.5 py-1.5 text-xs font-medium transition-colors ${
        active
          ? "border-accent bg-accent/15 text-accent"
          : "border-border bg-panel text-text-secondary hover:text-text-primary"
      }`}
    >
      {children}
    </button>
  );
}

export function WidgetEmbedModal({
  widgetId,
  title,
  onClose,
}: {
  widgetId: string | null;
  title: string;
  onClose: () => void;
}) {
  const [settings, setSettings] = useState<WidgetEmbedSettings | null>(null);
  const [embedUrl, setEmbedUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirty = useRef(false);
  const latest = useRef<WidgetEmbedSettings | null>(null);

  useEffect(() => {
    if (!widgetId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setSaveState("idle");
    setSettings(null);
    setEmbedUrl("");
    dirty.current = false;
    latest.current = null;

    getWidgetEmbedSettings(widgetId)
      .then((r) => {
        if (cancelled) return;
        setSettings(r.settings);
        latest.current = r.settings;
        setEmbedUrl(r.embedUrl);
      })
      .catch((err) => {
        if (!cancelled) setError(extractError(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      if (timer.current) {
        clearTimeout(timer.current);
        timer.current = null;
      }
    };
  }, [widgetId]);

  const persist = async (next: WidgetEmbedSettings) => {
    if (!widgetId) return;
    setSaveState("saving");
    try {
      const r = await updateWidgetEmbedSettings(widgetId, next);
      setEmbedUrl(r.embedUrl);
      setError(null);
      dirty.current = false;
      setSaveState("saved");
    } catch (err) {
      setError(extractError(err));
      setSaveState("idle");
    }
  };

  const patch = (p: Partial<WidgetEmbedSettings>) => {
    setSettings((prev) => {
      if (!prev) return prev;
      const next = { ...prev, ...p };
      latest.current = next;
      dirty.current = true;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        timer.current = null;
        void persist(next);
      }, 450);
      return next;
    });
  };

  const close = async () => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    if (dirty.current && latest.current) {
      await persist(latest.current);
    }
    onClose();
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(embedUrl);
      notifySuccess("Ссылка скопирована", "Вставьте её в OBS как источник «Браузер»");
    } catch {
      /* clipboard недоступен */
    }
  };

  if (!widgetId) return null;

  return (
    <Modal open onClose={() => void close()} title={`Встроить в OBS — ${title}`} wide>
      {loading ? (
        <div className="flex justify-center py-10">
          <Spinner />
        </div>
      ) : !settings ? (
        <div>
          <p className="text-sm text-red-500">{error ?? "Не удалось загрузить настройки"}</p>
          <div className="mt-4 flex justify-end">
            <Button variant="secondary" onClick={onClose}>
              Закрыть
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Ссылка для OBS */}
          <div>
            <Label>Ссылка для встраивания в OBS (источник «Браузер»)</Label>
            <div className="flex gap-2">
              <Input readOnly value={embedUrl} className="font-mono text-xs" onFocus={(e) => e.target.select()} />
              <Button variant="secondary" onClick={() => void copyLink()} className="shrink-0">
                Копировать
              </Button>
            </div>
            <p className="mt-1 text-xs text-text-secondary">
              OBS Studio → Источники → «+» → Браузер → вставьте ссылку. Размер источника установите{" "}
              <span className="font-medium text-text-primary">
                {settings.width}×{settings.height}
              </span>{" "}
              (как в полях ниже). Настройки сохраняются автоматически и применяются к виджету сразу.
            </p>
          </div>

          {/* Прозрачность фона */}
          <div>
            <div className="flex items-center justify-between">
              <Label htmlFor="embed-bg-opacity">Прозрачность фона (непрозрачность)</Label>
              <span className="text-xs text-text-secondary">{settings.bgOpacity}%</span>
            </div>
            <input
              id="embed-bg-opacity"
              type="range"
              min={0}
              max={100}
              step={1}
              value={settings.bgOpacity}
              onChange={(e) => patch({ bgOpacity: Number(e.target.value) })}
              className="w-full accent-[#9146FF]"
            />
            <p className="text-xs text-text-secondary">0% — полностью прозрачный фон, 100% — чёрный.</p>
          </div>

          {/* Размеры и шрифт */}
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <Label htmlFor="embed-font-size">Размер текста (px)</Label>
              <Input
                id="embed-font-size"
                type="number"
                min={10}
                max={120}
                value={settings.fontSize}
                onChange={(e) =>
                  patch({ fontSize: Math.min(120, Math.max(10, Number(e.target.value) || 10)) })
                }
              />
            </div>
            <div>
              <Label htmlFor="embed-width">Ширина окна (px)</Label>
              <Input
                id="embed-width"
                type="number"
                min={100}
                max={3840}
                value={settings.width}
                onChange={(e) =>
                  patch({ width: Math.min(3840, Math.max(100, Number(e.target.value) || 100)) })
                }
              />
            </div>
            <div>
              <Label htmlFor="embed-height">Высота окна (px)</Label>
              <Input
                id="embed-height"
                type="number"
                min={80}
                max={2160}
                value={settings.height}
                onChange={(e) =>
                  patch({ height: Math.min(2160, Math.max(80, Number(e.target.value) || 80)) })
                }
              />
            </div>
          </div>

          {/* Положение/центрирование текста */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Выравнивание текста</Label>
              <div className="flex flex-wrap gap-2">
                <AlignButton active={settings.textAlign === "left"} onClick={() => patch({ textAlign: "left" })}>
                  Слева
                </AlignButton>
                <AlignButton active={settings.textAlign === "center"} onClick={() => patch({ textAlign: "center" })}>
                  По центру
                </AlignButton>
                <AlignButton active={settings.textAlign === "right"} onClick={() => patch({ textAlign: "right" })}>
                  Справа
                </AlignButton>
              </div>
            </div>
            <div>
              <Label>Положение по вертикали</Label>
              <div className="flex flex-wrap gap-2">
                <AlignButton active={settings.verticalAlign === "top"} onClick={() => patch({ verticalAlign: "top" })}>
                  Сверху
                </AlignButton>
                <AlignButton
                  active={settings.verticalAlign === "middle"}
                  onClick={() => patch({ verticalAlign: "middle" })}
                >
                  По центру
                </AlignButton>
                <AlignButton
                  active={settings.verticalAlign === "bottom"}
                  onClick={() => patch({ verticalAlign: "bottom" })}
                >
                  Снизу
                </AlignButton>
              </div>
            </div>
          </div>

          {/* Цвета */}
          <div className="grid gap-4 sm:grid-cols-2">
            <ColorControl
              label="Цвет ника зрителя"
              value={settings.nicknameColor}
              onChange={(v) => patch({ nicknameColor: v })}
            />
            <ColorControl
              label="Цвет текста зрителя"
              value={settings.textColor}
              onChange={(v) => patch({ textColor: v })}
            />
          </div>

          {/* Эмодзи */}
          <label className="flex cursor-pointer items-center gap-2 text-sm text-text-primary">
            <input
              type="checkbox"
              checked={settings.showEmojis}
              onChange={(e) => patch({ showEmojis: e.target.checked })}
              className="h-4 w-4 rounded border-border accent-[#9146FF]"
            />
            Отображать смайлики / эмодзи
          </label>

          {/* Превью */}
          <div>
            <Label>Предпросмотр</Label>
            <div className="overflow-hidden rounded border border-border bg-[#0e0e10]">
              <div
                style={{
                  width: "100%",
                  height: 140,
                  fontSize: settings.fontSize,
                  color: settings.textColor,
                  textAlign: settings.textAlign,
                  backgroundColor: `rgba(0,0,0,${settings.bgOpacity / 100})`,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent:
                    settings.verticalAlign === "top"
                      ? "flex-start"
                      : settings.verticalAlign === "middle"
                        ? "center"
                        : "flex-end",
                  overflow: "hidden",
                  padding: 8,
                  boxSizing: "border-box",
                }}
              >
                <div className="break-words py-0.5 leading-snug">
                  <span
                    className="mr-1 rounded bg-[#9146FF] px-1 text-[0.7em] font-bold text-white"
                  >
                    TW
                  </span>
                  <span
                    className="font-semibold"
                    style={{ color: settings.nicknameColor, textShadow: "0 1px 2px rgba(0,0,0,0.85)" }}
                  >
                    Зритель:{" "}
                  </span>
                  <span style={{ color: settings.textColor, textShadow: "0 1px 2px rgba(0,0,0,0.85)" }}>
                    {settings.showEmojis ? "Привет! 😄 🎉" : "Привет!"}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {error && <p className="text-sm text-red-500">{error}</p>}

          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-text-secondary">
              {saveState === "saving" ? "Сохранение..." : saveState === "saved" ? "Сохранено ✓" : ""}
            </span>
            <Button variant="secondary" onClick={() => void close()}>
              Закрыть
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
