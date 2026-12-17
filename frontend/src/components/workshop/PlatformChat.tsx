import { useMemo } from "react";
import { useStreamStore } from "../../store/stream";
import { PROVIDER_META } from "../../lib/providers";
import type { Provider } from "../../types";
import { ChatMessageList } from "./ChatMessageList";
import { MessageComposer } from "./MessageComposer";

/** Отдельное окно чата одной платформы. */
export function PlatformChat({ provider }: { provider: Provider }) {
  const messages = useStreamStore((s) => s.messages);
  const filtered = useMemo(() => messages.filter((m) => m.provider === provider), [messages, provider]);

  return (
    <div className="flex h-full flex-col">
      <div className="min-h-0 flex-1">
        <ChatMessageList messages={filtered} showProvider={false} />
      </div>
      <MessageComposer single={provider} />
    </div>
  );
}

export function PlatformChatIcon({ provider }: { provider: Provider }) {
  return (
    <span
      className="flex h-4 w-4 items-center justify-center rounded text-[0.55rem] font-bold text-white"
      style={{ background: PROVIDER_META[provider].color }}
    >
      {PROVIDER_META[provider].short}
    </span>
  );
}
