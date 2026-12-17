import { useEffect, useMemo, useRef, useState } from "react";
import { usePrefsStore } from "../../store/prefs";
import { useAuthStore } from "../../store/auth";
import { PROVIDER_META } from "../../lib/providers";
import { moderateChat } from "../../api/chat";
import { notifySuccess, notifyError } from "../../lib/notifications";
import { extractError } from "../../lib/api";
import type { ChatMessage } from "../../store/stream";

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const ACTION_LABEL: Record<string, string> = {
  timeout: "Таймаут",
  ban: "Бан",
  unban: "Разбан",
};

export function ChatMessageList({
  messages,
  showProvider = true,
}: {
  messages: ChatMessage[];
  showProvider?: boolean;
}) {
  const fontSize = usePrefsStore((s) => s.fontSize);
  const compact = usePrefsStore((s) => s.compact);
  const stopWords = usePrefsStore((s) => s.stopWords);
  const nickname = useAuthStore((s) => s.user?.nickname);
  const ref = useRef<HTMLDivElement>(null);
  const [scrolledUp, setScrolledUp] = useState(false);
  const [menuFor, setMenuFor] = useState<number | null>(null);

  const mentionRe = useMemo(
    () => (nickname ? new RegExp(`@${escapeRegExp(nickname)}\\b`, "i") : null),
    [nickname],
  );

  const filtered = useMemo(() => {
    if (stopWords.length === 0) return messages;
    const lower = stopWords.map((w) => w.toLowerCase().trim()).filter(Boolean);
    if (lower.length === 0) return messages;
    return messages.filter((m) => !lower.some((w) => m.text.toLowerCase().includes(w)));
  }, [messages, stopWords]);

  useEffect(() => {
    const el = ref.current;
    if (!el || scrolledUp) return;
    el.scrollTop = el.scrollHeight;
  }, [filtered.length, scrolledUp]);

  const onScroll = () => {
    const el = ref.current;
    if (!el) return;
    setScrolledUp(el.scrollTop + el.clientHeight < el.scrollHeight - 24);
  };

  const scrollToBottom = () => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
    setScrolledUp(false);
  };

  const doModerate = async (m: ChatMessage, action: "timeout" | "ban" | "unban") => {
    setMenuFor(null);
    try {
      const r = await moderateChat({
        provider: m.provider,
        action,
        targetUserId: m.author.id,
        targetNickname: m.author.nickname,
        durationSeconds: action === "timeout" ? 600 : undefined,
      });
      const res = r.results[0];
      if (res?.ok) {
        notifySuccess(`${ACTION_LABEL[action]}: ${m.author.nickname}`, `${PROVIDER_META[m.provider].label}`);
      } else {
        notifyError(`Ошибка модерации (${m.author.nickname})`, res?.error ?? "Не удалось");
      }
    } catch (err) {
      notifyError("Ошибка модерации", extractError(err));
    }
  };

  return (
    <div className="relative h-full">
      <div ref={ref} onScroll={onScroll} className="h-full overflow-y-auto px-2 py-1" style={{ fontSize }}>
        {filtered.map((m, i) => {
          const isMention = mentionRe?.test(m.text) ?? false;
          const menuOpen = menuFor === i;
          return (
            <div key={i}>
              <div
                onClick={() => (m.isSelf ? undefined : setMenuFor(menuOpen ? null : i))}
                className={`${compact ? "py-0.5" : "py-1"} break-words leading-snug ${
                  isMention ? "rounded bg-amber-500/15 px-1" : ""
                } ${m.isSelf ? "" : "cursor-pointer hover:bg-panel/50"}`}
              >
                {showProvider && !m.isSelf && (
                  <span
                    className="mr-1 rounded px-1 text-[0.7em] font-bold text-white"
                    style={{ background: PROVIDER_META[m.provider].color }}
                  >
                    {PROVIDER_META[m.provider].short}
                  </span>
                )}
                {m.isSelf && (
                  <span className="mr-1 rounded bg-accent px-1 text-[0.7em] font-bold text-white">ВЫ</span>
                )}
                <span className={`font-semibold ${m.isSelf ? "text-accent" : "text-text-primary"}`}>
                  {m.author.nickname}:{" "}
                </span>
                <span className="text-text-primary">{m.text}</span>
              </div>

              {menuOpen && !m.isSelf && (
                <div className="mb-1 ml-4 flex flex-wrap gap-1.5 rounded border border-border bg-panel p-1.5">
                  <button
                    onClick={() => void doModerate(m, "timeout")}
                    className="rounded bg-amber-500/15 px-2 py-1 text-xs font-medium text-amber-500 transition-colors hover:bg-amber-500/25"
                  >
                    ⏱ Таймаут 10 мин
                  </button>
                  <button
                    onClick={() => void doModerate(m, "ban")}
                    className="rounded bg-red-500/15 px-2 py-1 text-xs font-medium text-red-500 transition-colors hover:bg-red-500/25"
                  >
                    🚫 Бан
                  </button>
                  <button
                    onClick={() => void doModerate(m, "unban")}
                    className="rounded bg-panel px-2 py-1 text-xs font-medium text-text-secondary transition-colors hover:text-text-primary"
                  >
                    ↩ Разбан
                  </button>
                </div>
              )}
            </div>
          );
        })}
        {filtered.length === 0 && (
          <div className="py-4 text-center text-sm text-text-secondary">Нет сообщений</div>
        )}
      </div>

      {scrolledUp && (
        <button
          onClick={scrollToBottom}
          className="absolute bottom-2 right-2 rounded-full bg-accent px-3 py-1 text-xs font-semibold text-white shadow-lg"
        >
          Прокрутить вниз ↓
        </button>
      )}
    </div>
  );
}
