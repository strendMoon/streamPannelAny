import { useEffect, useRef, useState } from "react";
import { useNotificationStore } from "../../store/notifications";
import { useToastStore } from "../../store/toast";
import { getNotifications, markAllRead } from "../../api/notifications";
import type { ToastLevel } from "../../store/toast";

const LEVEL_ICON: Record<ToastLevel, string> = {
  info: "ℹ️",
  success: "✅",
  warning: "⚠️",
  error: "❌",
};

/** «Колокольчик» уведомлений: бейдж непрочитанных + окошко со списком и кнопкой «Очистить». */
export function NotificationBell() {
  const unread = useNotificationStore((s) => s.unread);
  const count = useNotificationStore((s) => s.unreadCount);
  const setFromServer = useNotificationStore((s) => s.setFromServer);
  const clearAll = useNotificationStore((s) => s.clearAll);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void getNotifications()
      .then((r) => setFromServer(r.items, r.unread))
      .catch(() => {});
  }, [setFromServer]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const onClear = async () => {
    await markAllRead().catch(() => {});
    clearAll();
    // Сразу скрываем и всплывающие тосты, если они ещё не пропали по таймауту
    useToastStore.getState().clearAll();
  };

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        title="Уведомления"
        className="relative flex h-9 w-9 items-center justify-center rounded border border-border bg-panel text-base transition-colors hover:text-text-primary"
      >
        🔔
        {count > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[0.65rem] font-bold text-white">
            {count > 99 ? "99+" : count}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full z-[70] mt-2 w-80 overflow-hidden rounded-lg border border-border bg-surface shadow-xl">
          <div className="flex items-center justify-between border-b border-border px-4 py-2">
            <span className="text-sm font-semibold text-text-primary">Уведомления</span>
            <button
              onClick={() => void onClear()}
              disabled={count === 0}
              className="text-xs text-accent transition-opacity hover:opacity-80 disabled:opacity-40"
            >
              Очистить
            </button>
          </div>
          <div className="max-h-80 overflow-y-auto">
            {unread.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-text-secondary">Нет непрочитанных уведомлений</p>
            ) : (
              unread.map((n) => (
                <div key={n.id} className="flex gap-2 border-b border-border/50 px-4 py-2.5">
                  <span className="mt-0.5 text-sm leading-none">{LEVEL_ICON[n.level] ?? "ℹ️"}</span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-text-primary">{n.title}</p>
                    {n.message && <p className="break-words text-xs text-text-secondary">{n.message}</p>}
                    <p className="mt-0.5 text-[0.65rem] text-text-secondary">
                      {new Date(n.createdAt).toLocaleString("ru-RU")}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
