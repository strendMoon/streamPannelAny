import { useToastStore, type ToastLevel } from "../store/toast";

const levelStyles: Record<ToastLevel, string> = {
  info: "border-accent/40 bg-surface",
  success: "border-green-500/40 bg-green-500/15",
  warning: "border-amber-500/40 bg-amber-500/15",
  error: "border-red-500/40 bg-red-500/15",
};

const levelIcons: Record<ToastLevel, string> = {
  info: "ℹ️",
  success: "✅",
  warning: "⚠️",
  error: "❌",
};

/** Глобальный контейнер всплывающих уведомлений (тостов). */
export function ToastHost() {
  const toasts = useToastStore((s) => s.toasts);
  const dismiss = useToastStore((s) => s.dismiss);

  return (
    <div className="pointer-events-none fixed right-4 top-16 z-[60] flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto animate-[toast-in_0.2s_ease-out] rounded-lg border p-3 shadow-lg backdrop-blur ${levelStyles[t.level]}`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-sm leading-none">{levelIcons[t.level]}</span>
              <span className="text-sm font-semibold text-text-primary">{t.title}</span>
            </div>
            <button
              onClick={() => dismiss(t.id)}
              className="text-text-secondary transition-colors hover:text-text-primary"
              aria-label="Закрыть"
            >
              ✕
            </button>
          </div>
          {t.message && <p className="mt-1 break-words text-sm text-text-secondary">{t.message}</p>}
        </div>
      ))}
    </div>
  );
}
