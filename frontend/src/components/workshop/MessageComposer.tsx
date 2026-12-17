import { useMemo, useState } from "react";
import { sendChatMessage } from "../../api/chat";
import { extractError } from "../../lib/api";
import { CHAT_PLATFORMS, PROVIDER_META } from "../../lib/providers";
import { useProfileStore } from "../../store/profile";
import { useStreamStore } from "../../store/stream";
import { useAuthStore } from "../../store/auth";
import type { Provider } from "../../types";

const MAX_LEN = 500;

export function MessageComposer({ single }: { single?: Provider }) {
  const platforms = useProfileStore((s) => s.platforms);
  const [text, setText] = useState("");
  const [broadcastAll, setBroadcastAll] = useState(true);
  const [selected, setSelected] = useState<Partial<Record<Provider, boolean>>>({});
  const [sending, setSending] = useState(false);
  const [results, setResults] = useState<{ provider: Provider; ok: boolean; error?: string }[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const connectedMap: Record<Provider, boolean> = {
    vk_live: platforms.vkLive,
    youtube: platforms.youtube,
    twitch: platforms.twitch,
    donationalerts: platforms.donationalerts,
    kick: platforms.kick,
  };

  const effectiveProviders = useMemo<Provider[]>(() => {
    if (single) return [single];
    if (broadcastAll) return CHAT_PLATFORMS.filter((p) => connectedMap[p]);
    return CHAT_PLATFORMS.filter((p) => connectedMap[p] && selected[p]);
  }, [single, broadcastAll, selected, platforms]);

  const send = async () => {
    const value = text.trim();
    if (!value) return;
    setSending(true);
    setError(null);
    setResults(null);
    try {
      const r = await sendChatMessage(value, effectiveProviders);
      setResults(r.results);
      // Эхо собственного сообщения — чтобы оно сразу появилось в чате/виджете
      useStreamStore.getState().pushMessage({
        provider: effectiveProviders[0] ?? "youtube",
        channelId: "",
        author: { id: "self", nickname: useAuthStore.getState().user?.nickname ?? "Вы" },
        text: value,
        sentAt: new Date().toISOString(),
        isSelf: true,
      });
      setText("");
    } catch (err) {
      setError(extractError(err));
    } finally {
      setSending(false);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void send();
    }
  };

  return (
    <div className="border-t border-border p-2">
      {!single && (
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <label className="flex cursor-pointer items-center gap-1.5 text-xs text-text-secondary">
            <input
              type="checkbox"
              checked={broadcastAll}
              onChange={(e) => setBroadcastAll(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-border accent-[#9146FF]"
            />
            Рассылать во все чаты
          </label>

          <div className="flex items-center gap-1">
            {CHAT_PLATFORMS.map((p) => {
              const connected = connectedMap[p];
              const active = broadcastAll ? connected : connected && selected[p];
              return (
                <button
                  key={p}
                  disabled={!connected || broadcastAll}
                  onClick={() => setSelected((s) => ({ ...s, [p]: !s[p] }))}
                  title={`${PROVIDER_META[p].label}${connected ? "" : " (не привязана)"}`}
                  className={`flex h-6 min-w-6 items-center justify-center rounded px-1 text-[0.65rem] font-bold transition-opacity ${
                    !connected ? "opacity-30" : active ? "text-white" : "opacity-60 text-white"
                  }`}
                  style={{ background: PROVIDER_META[p].color }}
                >
                  {PROVIDER_META[p].short}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex items-end gap-2">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value.slice(0, MAX_LEN))}
          onKeyDown={onKeyDown}
          rows={2}
          placeholder="Написать сообщение..."
          className="min-h-[40px] flex-1 resize-none rounded border border-border bg-panel px-3 py-2 text-sm text-text-primary placeholder:text-text-secondary focus:outline-none focus:ring-2 focus:ring-accent"
        />
        <div className="flex flex-col items-end gap-1">
          <button
            onClick={() => void send()}
            disabled={!text.trim() || sending || effectiveProviders.length === 0}
            className="rounded bg-accent px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            {sending ? "..." : "Отправить"}
          </button>
          <span className={`text-[0.7rem] ${text.length >= MAX_LEN ? "text-red-500" : "text-text-secondary"}`}>
            {text.length}/{MAX_LEN}
          </span>
        </div>
      </div>

      {error && <p className="mt-1 text-xs text-red-500">{error}</p>}

      {results && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {results.map((r) => (
            <span
              key={r.provider}
              title={r.ok ? "Доставлено" : r.error}
              className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[0.65rem] font-medium ${
                r.ok ? "bg-green-500/15 text-green-500" : "bg-red-500/15 text-red-500"
              }`}
            >
              {PROVIDER_META[r.provider].short} {r.ok ? "✓" : "✗"}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
