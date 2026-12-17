import { useEffect, useState, type ReactNode } from "react";
import { getWidgetSettings, updateWidgetSettings } from "../../api/widgets";
import { extractError } from "../../lib/api";
import { useWorkshopStore } from "../../store/workshop";
import { MODULE_META, PROVIDER_META } from "../../lib/providers";
import { notifySuccess } from "../../lib/notifications";
import type { DonationAlertsSettings, Provider } from "../../types";
import { Button, Card, Input, Label, Spinner } from "../../components/ui";

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm text-text-primary">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 rounded border-border accent-[#9146FF]"
      />
      {label}
    </label>
  );
}

const MODULE_DESCRIPTIONS: Record<string, string> = {
  unified_chat: "Все чаты подключённых платформ в одном окне",
  chat_vk_live: "Чат VK Live",
  chat_youtube: "Чат YouTube",
  chat_twitch: "Чат Twitch",
  chat_kick: "Чат Kick",
  donation_feed: "Лента донатов DonationAlerts",
  control_panel: "Статусы платформ, рестрим и битрейт",
  preview_obs: "Локальный поток, который отправляет OBS",
  preview_twitch: "Встроенный плеер трансляции Twitch",
  preview_youtube: "Встроенный плеер трансляции YouTube",
  preview_kick: "Встроенный плеер трансляции Kick",
  preview_vk_live: "Встроенный плеер трансляции VK Live",
};

function ModuleIcon({ id }: { id: string }) {
  const platformById: Record<string, Provider> = {
    chat_vk_live: "vk_live",
    chat_youtube: "youtube",
    chat_twitch: "twitch",
    chat_kick: "kick",
    preview_twitch: "twitch",
    preview_youtube: "youtube",
    preview_kick: "kick",
    preview_vk_live: "vk_live",
  };
  const platform = platformById[id];
  if (platform) {
    const meta = PROVIDER_META[platform];
    return (
      <span
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white shadow-inner"
        style={{ background: meta.color }}
      >
        {meta.short}
      </span>
    );
  }
  const emoji: Record<string, string> = {
    unified_chat: "💬",
    donation_feed: "💜",
    control_panel: "📊",
    preview_obs: "🎥",
  };
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-panel text-lg">
      {emoji[id] ?? "🧩"}
    </span>
  );
}

function VisibilityCard({
  id,
  title,
  description,
  visible,
  onToggle,
}: {
  id: string;
  title: string;
  description: string;
  visible: boolean;
  onToggle: () => void;
  children?: ReactNode;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={visible}
      onClick={onToggle}
      className={`group flex w-full items-center gap-3 rounded-lg border p-3 text-left transition-all ${
        visible
          ? "border-border bg-panel/50 hover:border-accent/50 hover:bg-panel"
          : "border-border/60 bg-panel/20 opacity-60 hover:border-border hover:bg-panel/40 hover:opacity-80"
      }`}
    >
      <ModuleIcon id={id} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-text-primary">{title}</p>
        <p className="mt-0.5 line-clamp-2 text-xs text-text-secondary">{description}</p>
      </div>
      <span
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
          visible ? "bg-accent" : "bg-border"
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
            visible ? "translate-x-[18px]" : "translate-x-0.5"
          }`}
        />
      </span>
    </button>
  );
}

/** Настройки виджетов: видимость виджетов Мастерской + кастомизация DonationAlerts. */
export function WidgetsSettings() {
  const [settings, setSettings] = useState<DonationAlertsSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const layout = useWorkshopStore((s) => s.layout);
  const setVisible = useWorkshopStore((s) => s.setVisible);
  const loadLayout = useWorkshopStore((s) => s.load);

  useEffect(() => {
    void loadLayout();
    getWidgetSettings()
      .then((r) => setSettings(r.donationalerts ?? null))
      .catch((err) => setError(extractError(err)))
      .finally(() => setLoading(false));
  }, [loadLayout]);

  const set = (patch: Partial<DonationAlertsSettings>) =>
    setSettings((s) => (s ? { ...s, ...patch } : s));

  const save = async () => {
    if (!settings) return;
    setSaving(true);
    setError(null);
    try {
      await updateWidgetSettings({ donationalerts: settings });
      notifySuccess("Настройки сохранены", "Виджет DonationAlerts обновлён");
    } catch (err) {
      setError(extractError(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading || !layout) {
    return (
      <div className="flex justify-center py-10">
        <Spinner />
      </div>
    );
  }
  if (!settings) return null;

  const modules = Object.entries(MODULE_META);
  const visibleCount = modules.filter(([id]) => layout[id]?.visible ?? true).length;

  return (
    <div className="space-y-6">
      <Card className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-text-primary">Видимость виджетов Мастерской</h2>
            <p className="mt-1 text-sm text-text-secondary">
              Включайте и скрывайте виджеты на экране «Мастерской». Настройки сохраняются автоматически.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-accent/15 px-2.5 py-1 text-xs font-medium text-accent">
            Показано {visibleCount} из {modules.length}
          </span>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {modules.map(([id, meta]) => {
            const visible = layout[id]?.visible ?? true;
            return (
              <VisibilityCard
                key={id}
                id={id}
                title={meta.title}
                description={MODULE_DESCRIPTIONS[id] ?? ""}
                visible={visible}
                onToggle={() => void setVisible(id, !visible)}
              />
            );
          })}
        </div>
      </Card>

      <Card className="p-6">
        <h2 className="text-base font-semibold text-text-primary">Виджет DonationAlerts</h2>
        <p className="mt-1 text-sm text-text-secondary">
          Настройки применяются к OBS-виджету алертов донатов (обновляется автоматически).
        </p>

        <div className="mt-4 space-y-6">
          <div>
            <Label>Отображать в сообщении</Label>
            <div className="flex flex-wrap gap-4">
              <Toggle label="Имя" checked={settings.showName} onChange={(v) => set({ showName: v })} />
              <Toggle label="Текст" checked={settings.showMessage} onChange={(v) => set({ showMessage: v })} />
              <Toggle label="Сумма" checked={settings.showAmount} onChange={(v) => set({ showAmount: v })} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <Label htmlFor="ws-font">Размер шрифта (px)</Label>
              <Input
                id="ws-font"
                type="number"
                value={settings.fontSize}
                min={10}
                max={80}
                onChange={(e) => set({ fontSize: Number(e.target.value) })}
              />
            </div>
            <div>
              <Label htmlFor="ws-width">Ширина (px)</Label>
              <Input
                id="ws-width"
                type="number"
                value={settings.width}
                min={100}
                max={2000}
                onChange={(e) => set({ width: Number(e.target.value) })}
              />
            </div>
            <div>
              <Label htmlFor="ws-height">Высота (px)</Label>
              <Input
                id="ws-height"
                type="number"
                value={settings.height}
                min={50}
                max={2000}
                onChange={(e) => set({ height: Number(e.target.value) })}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="ws-font-color">Цвет текста</Label>
              <div className="flex items-center gap-2">
                <input
                  id="ws-font-color"
                  type="color"
                  value={settings.fontColor}
                  onChange={(e) => set({ fontColor: e.target.value })}
                  className="h-9 w-12 cursor-pointer rounded border border-border bg-panel"
                />
                <span className="font-mono text-sm text-text-secondary">{settings.fontColor}</span>
              </div>
            </div>
            <div>
              <Label htmlFor="ws-accent-color">Цвет суммы</Label>
              <div className="flex items-center gap-2">
                <input
                  id="ws-accent-color"
                  type="color"
                  value={settings.accentColor}
                  onChange={(e) => set({ accentColor: e.target.value })}
                  className="h-9 w-12 cursor-pointer rounded border border-border bg-panel"
                />
                <span className="font-mono text-sm text-text-secondary">{settings.accentColor}</span>
              </div>
            </div>
          </div>

          {error && <p className="text-sm text-red-500">{error}</p>}

          <Button onClick={() => void save()} disabled={saving}>
            {saving ? "Сохранение..." : "Сохранить настройки"}
          </Button>
        </div>
      </Card>
    </div>
  );
}
