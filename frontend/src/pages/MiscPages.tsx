import { useMemo, useState } from "react";
import { useStreamStore } from "../store/stream";
import { Badge, Card, Input } from "../components/ui";
import { CHAT_PLATFORMS, PROVIDER_META, PLATFORM_LABELS } from "../lib/providers";
import type { Provider } from "../types";

const rouble = new Intl.NumberFormat("ru-RU");

export function StatsPage() {
  const messages = useStreamStore((s) => s.messages);
  const donations = useStreamStore((s) => s.donations);

  const perProvider = useMemo(() => {
    const map: Partial<Record<Provider, number>> = {};
    for (const m of messages) map[m.provider] = (map[m.provider] ?? 0) + 1;
    return map;
  }, [messages]);

  const totalAmount = donations.reduce((s, d) => s + d.amount, 0);
  const uniqueChatters = new Set(messages.map((m) => m.author.id)).size;
  const maxCount = Math.max(1, ...CHAT_PLATFORMS.map((p) => perProvider[p] ?? 0));

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-bold text-text-primary">Статистика</h1>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card className="p-4">
          <p className="text-2xl font-bold text-text-primary">{messages.length}</p>
          <p className="text-xs text-text-secondary">Сообщений за сессию</p>
        </Card>
        <Card className="p-4">
          <p className="text-2xl font-bold text-accent">{donations.length}</p>
          <p className="text-xs text-text-secondary">Донатов</p>
        </Card>
        <Card className="p-4">
          <p className="text-2xl font-bold text-accent">{rouble.format(totalAmount)} ₽</p>
          <p className="text-xs text-text-secondary">Сумма донатов</p>
        </Card>
        <Card className="p-4">
          <p className="text-2xl font-bold text-text-primary">{uniqueChatters}</p>
          <p className="text-xs text-text-secondary">Активных зрителей</p>
        </Card>
      </div>

      <Card className="p-6">
        <h2 className="mb-4 text-base font-semibold text-text-primary">Сообщения по платформам</h2>
        <div className="space-y-3">
          {CHAT_PLATFORMS.map((p) => {
            const count = perProvider[p] ?? 0;
            return (
              <div key={p} className="flex items-center gap-3">
                <span
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-[0.6rem] font-bold text-white"
                  style={{ background: PROVIDER_META[p].color }}
                >
                  {PROVIDER_META[p].short}
                </span>
                <span className="w-24 shrink-0 text-sm text-text-secondary">{PLATFORM_LABELS[p]}</span>
                <div className="h-2.5 flex-1 overflow-hidden rounded bg-panel">
                  <div
                    className="h-full rounded transition-all"
                    style={{ width: `${(count / maxCount) * 100}%`, background: PROVIDER_META[p].color }}
                  />
                </div>
                <span className="w-10 text-right text-sm font-semibold text-text-primary">{count}</span>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

const fmt = new Intl.NumberFormat("ru-RU", { style: "currency", currency: "RUB", maximumFractionDigits: 0 });

export function DonationPage() {
  const donations = useStreamStore((s) => s.donations);
  const [minAmount, setMinAmount] = useState("");
  const [search, setSearch] = useState("");

  const filtered = useMemo(() => {
    return donations
      .filter((d) => d.provider === "donationalerts")
      .filter((d) => !minAmount || d.amount >= Number(minAmount))
      .filter((d) => !search || d.username.toLowerCase().includes(search.toLowerCase()))
      .slice()
      .reverse();
  }, [donations, minAmount, search]);

  const total = filtered.reduce((s, d) => s + d.amount, 0);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-text-primary">Донат</h1>

      <p className="text-sm text-text-secondary">Донаты поступают из сервиса DonationAlerts.</p>

      <div className="flex flex-wrap gap-3">
        <Input
          type="number"
          placeholder="Мин. сумма"
          value={minAmount}
          onChange={(e) => setMinAmount(e.target.value)}
          className="w-32"
        />
        <Input
          placeholder="Поиск по имени"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-48"
        />
      </div>

      <Card className="overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs uppercase text-text-secondary">
              <th className="px-4 py-3">Имя</th>
              <th className="px-4 py-3">Платформа</th>
              <th className="px-4 py-3">Сообщение</th>
              <th className="px-4 py-3">Сумма</th>
              <th className="px-4 py-3">Дата</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-text-secondary">
                  Донатов нет
                </td>
              </tr>
            ) : (
              filtered.map((d, i) => (
                <tr key={i} className="border-b border-border/50 last:border-0">
                  <td className="px-4 py-3 font-medium text-text-primary">{d.username}</td>
                  <td className="px-4 py-3">
                    <Badge color="purple">{PROVIDER_META[d.provider].label}</Badge>
                  </td>
                  <td className="max-w-[300px] truncate px-4 py-3 text-text-secondary">{d.message ?? "—"}</td>
                  <td className="px-4 py-3 font-semibold text-accent">{fmt.format(d.amount)}</td>
                  <td className="px-4 py-3 text-text-secondary">{new Date(d.sentAt).toLocaleTimeString("ru-RU")}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </Card>

      <p className="text-sm text-text-secondary">Итого за выбранные: {fmt.format(total)}</p>
    </div>
  );
}
