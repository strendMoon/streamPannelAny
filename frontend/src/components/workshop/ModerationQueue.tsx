import { useStreamStore, messageKey } from "../../store/stream";
import { PROVIDER_META } from "../../lib/providers";

/** Очередь «На модерации»: сообщения, удержанные фильтром (стоп-слова/ссылки). */
export function ModerationQueue() {
  const held = useStreamStore((s) => s.heldMessages);
  const approveHeld = useStreamStore((s) => s.approveHeld);
  const rejectHeld = useStreamStore((s) => s.rejectHeld);

  return (
    <div className="h-full overflow-y-auto px-2 py-1">
      {held.length === 0 ? (
        <div className="py-6 text-center text-sm text-text-secondary">Нет сообщений на модерации</div>
      ) : (
        held.map((m, i) => (
          <div key={i} className="mb-1 rounded border border-border bg-panel p-2">
            <div className="break-words text-sm leading-snug">
              <span
                className="mr-1 rounded px-1 text-[0.7em] font-bold text-white"
                style={{ background: PROVIDER_META[m.provider].color }}
              >
                {PROVIDER_META[m.provider].short}
              </span>
              <span className="font-semibold text-text-primary">{m.author.nickname}: </span>
              <span className="text-text-primary">{m.text}</span>
            </div>
            <div className="mt-1.5 flex gap-1.5">
              <button
                onClick={() => approveHeld(messageKey(m))}
                className="rounded bg-green-500/15 px-2 py-1 text-xs font-medium text-green-500 transition-colors hover:bg-green-500/25"
              >
                ✓ Одобрить
              </button>
              <button
                onClick={() => rejectHeld(messageKey(m))}
                className="rounded bg-red-500/15 px-2 py-1 text-xs font-medium text-red-500 transition-colors hover:bg-red-500/25"
              >
                ✕ Отклонить
              </button>
            </div>
          </div>
        ))
      )}
    </div>
  );
}
