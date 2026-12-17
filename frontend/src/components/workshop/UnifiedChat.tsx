import { useState } from "react";
import { useStreamStore } from "../../store/stream";
import { ChatMessageList } from "./ChatMessageList";
import { MessageComposer } from "./MessageComposer";
import { ModerationQueue } from "./ModerationQueue";

/** Единый мультичат: сообщения всех платформ в одном окне + очередь модерации. */
export function UnifiedChat() {
  const messages = useStreamStore((s) => s.messages);
  const heldCount = useStreamStore((s) => s.heldMessages.length);
  const [view, setView] = useState<"chat" | "moderation">("chat");

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 border-b border-border">
        <button
          onClick={() => setView("chat")}
          className={`px-3 py-1.5 text-xs font-medium transition-colors ${
            view === "chat" ? "border-b-2 border-accent text-accent" : "text-text-secondary hover:text-text-primary"
          }`}
        >
          Чат
        </button>
        <button
          onClick={() => setView("moderation")}
          className={`flex items-center gap-1 px-3 py-1.5 text-xs font-medium transition-colors ${
            view === "moderation"
              ? "border-b-2 border-accent text-accent"
              : "text-text-secondary hover:text-text-primary"
          }`}
        >
          На модерации
          {heldCount > 0 && (
            <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[0.65rem] font-bold text-white">
              {heldCount}
            </span>
          )}
        </button>
      </div>

      <div className="min-h-0 flex-1">
        {view === "chat" ? <ChatMessageList messages={messages} /> : <ModerationQueue />}
      </div>

      {view === "chat" && <MessageComposer />}
    </div>
  );
}
