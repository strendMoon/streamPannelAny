import { useStreamStore, type ChatMessage, type Donation, type ProviderStatus } from "../store/stream";
import { useAuthStore } from "../store/auth";
import { usePrefsStore } from "../store/prefs";
import { playDonationSound, playMentionSound } from "./sound";
import type { Provider } from "../types";

interface RawEvent {
  type: string;
  provider?: Provider;
  channelId?: string;
  author?: { id: string; nickname: string; avatarUrl?: string };
  text?: string;
  sentAt?: string;
  amount?: number;
  currency?: string;
  username?: string;
  message?: string;
  status?: ProviderStatus;
  requestId?: string;
  results?: { provider: Provider; ok: boolean; error?: string }[];
}

function toChatMessage(event: RawEvent): ChatMessage {
  return {
    provider: event.provider ?? "twitch",
    channelId: event.channelId ?? "",
    author: event.author ?? { id: "?", nickname: "?" },
    text: event.text ?? "",
    sentAt: event.sentAt ?? new Date().toISOString(),
  };
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Звук при упоминании стримера в чате (@никнейм), если звук не выключен. */
function maybePlayMentionSound(msg: ChatMessage): void {
  const s = useStreamStore.getState();
  if (s.muted) return;
  const nickname = useAuthStore.getState().user?.nickname;
  if (!nickname) return;
  const re = new RegExp(`@${escapeRegExp(nickname)}\\b`, "i");
  if (re.test(msg.text)) playMentionSound();
}

/** Проверяет, нужно ли удержать сообщение на модерацию (стоп-слова/ссылки). */
function shouldHold(text: string, stopWords: string[], blockLinks: boolean): boolean {
  if (blockLinks && /(https?:\/\/|www\.)/i.test(text)) return true;
  const lower = text.toLowerCase();
  return stopWords.some((w) => w && lower.includes(w.trim().toLowerCase()));
}

/** Единая точка приёма событий Socket.io -> store (+ звук доната/упоминания). */
export function handleStreamEvent(event: RawEvent): void {
  const s = useStreamStore.getState();

  switch (event.type) {
    case "chat.message": {
      const msg = toChatMessage(event);
      const prefs = usePrefsStore.getState();
      // Стримерские сообщения (эхо) не модерируются
      if (!msg.isSelf && shouldHold(msg.text, prefs.stopWords, prefs.blockLinks)) {
        s.holdMessage(msg);
      } else {
        s.pushMessage(msg);
        maybePlayMentionSound(msg);
      }
      break;
    }
    case "donation.alert": {
      const d: Donation = {
        provider: event.provider ?? "donationalerts",
        amount: event.amount ?? 0,
        currency: event.currency ?? "RUB",
        username: event.username ?? "anonymous",
        message: event.message,
        sentAt: event.sentAt ?? new Date().toISOString(),
      };
      s.pushDonation(d);
      if (!s.muted) playDonationSound();
      break;
    }
    case "provider.status":
      if (event.provider && event.status) s.setProviderStatus(event.provider, event.status);
      break;
    case "chat.send_result":
      if (event.requestId && event.results) s.setSendResult(event.requestId, event.results);
      break;
  }
}

/** Заполнение истории сообщений и донатов при подключении (событие `stream:history`). */
export function handleStreamHistory(payload: { messages?: RawEvent[]; donations?: RawEvent[] }): void {
  const s = useStreamStore.getState();

  const messages = (payload.messages ?? []).map(toChatMessage);
  s.seedMessages(messages);

  const donations = (payload.donations ?? []).map(toDonation);
  s.seedDonations(donations);
}

function toDonation(event: RawEvent): Donation {
  return {
    provider: event.provider ?? "donationalerts",
    amount: event.amount ?? 0,
    currency: event.currency ?? "RUB",
    username: event.username ?? "anonymous",
    message: event.message,
    sentAt: event.sentAt ?? new Date().toISOString(),
  };
}
