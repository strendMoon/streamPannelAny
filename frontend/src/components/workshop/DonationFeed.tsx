import { useStreamStore } from "../../store/stream";
import { PROVIDER_META } from "../../lib/providers";

const fmt = new Intl.NumberFormat("ru-RU", { style: "currency", currency: "RUB", maximumFractionDigits: 0 });

/** Лента донатов в реальном времени. */
export function DonationFeed() {
  const donations = useStreamStore((s) => s.donations);

  return (
    <div className="h-full overflow-y-auto p-2">
      {donations.length === 0 ? (
        <div className="py-6 text-center text-sm text-text-secondary">Донатов пока нет</div>
      ) : (
        <div className="space-y-2">
          {donations.map((d, i) => (
            <div
              key={i}
              className="alert-in flex items-center gap-3 rounded border border-border bg-panel p-3"
              style={{ borderLeftColor: PROVIDER_META[d.provider].color, borderLeftWidth: 3 }}
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white" style={{ background: PROVIDER_META[d.provider].color }}>
                {PROVIDER_META[d.provider].short}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-text-primary">{d.username}</p>
                {d.message && <p className="truncate text-xs text-text-secondary">{d.message}</p>}
              </div>
              <span className="shrink-0 text-sm font-bold text-accent">{fmt.format(d.amount)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
