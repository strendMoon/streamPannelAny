import { create } from "zustand";
import type { Provider } from "../types";

export type ProviderStatus = "connected" | "connecting" | "disconnected" | "error" | "token_expired";

export interface ChatMessage {
  provider: Provider;
  channelId: string;
  author: { id: string; nickname: string; avatarUrl?: string };
  text: string;
  sentAt: string;
  /** Сообщение самого стримера (эхо) — подсветка «Вы». */
  isSelf?: boolean;
}

export interface Donation {
  provider: Provider;
  amount: number;
  currency: string;
  username: string;
  message?: string;
  sentAt: string;
}

export interface DeliveryResult {
  provider: Provider;
  ok: boolean;
  error?: string;
}

interface StreamState {
  connected: boolean;
  messages: ChatMessage[];
  /** Сообщения, ожидающие модерации (удержаны фильтром стоп-слов/ссылок). */
  heldMessages: ChatMessage[];
  donations: Donation[];
  providerStatus: Partial<Record<Provider, ProviderStatus>>;
  lastSendResult: { requestId: string; results: DeliveryResult[] } | null;
  muted: boolean;
  setConnected: (v: boolean) => void;
  pushMessage: (m: ChatMessage) => void;
  pushDonation: (d: Donation) => void;
  seedMessages: (history: ChatMessage[]) => void;
  seedDonations: (history: Donation[]) => void;
  holdMessage: (m: ChatMessage) => void;
  approveHeld: (key: string) => void;
  rejectHeld: (key: string) => void;
  setProviderStatus: (p: Provider, s: ProviderStatus) => void;
  setSendResult: (requestId: string, results: DeliveryResult[]) => void;
  setMuted: (v: boolean) => void;
  reset: () => void;
}

const MAX_MESSAGES = 300;
const MAX_DONATIONS = 100;
const MAX_HELD = 100;

/** Уникальный ключ сообщения (для сопоставления в очереди модерации). */
export function messageKey(m: ChatMessage): string {
  return `${m.sentAt}|${m.provider}|${m.author.id}|${m.text}`;
}

export const useStreamStore = create<StreamState>((set) => ({
  connected: false,
  messages: [],
  heldMessages: [],
  donations: [],
  providerStatus: {},
  lastSendResult: null,
  muted: typeof localStorage !== "undefined" ? localStorage.getItem("stream_muted") === "1" : false,
  setConnected: (connected) => set({ connected }),
  pushMessage: (m) => set((s) => ({ messages: [...s.messages.slice(-(MAX_MESSAGES - 1)), m] })),
  pushDonation: (d) => set((s) => ({ donations: [...s.donations.slice(-(MAX_DONATIONS - 1)), d] })),
  seedMessages: (history) =>
    set((s) => {
      const existing = new Set(s.messages.map((m) => messageKey(m)));
      const fresh = history.filter((m) => !existing.has(messageKey(m)));
      return { messages: [...fresh, ...s.messages].slice(-MAX_MESSAGES) };
    }),
  seedDonations: (history) =>
    set((s) => {
      const existing = new Set(s.donations.map((d) => `${d.sentAt}|${d.username}|${d.amount}`));
      const fresh = history.filter((d) => !existing.has(`${d.sentAt}|${d.username}|${d.amount}`));
      return { donations: [...fresh, ...s.donations].slice(-MAX_DONATIONS) };
    }),
  holdMessage: (m) => set((s) => ({ heldMessages: [...s.heldMessages, m].slice(-MAX_HELD) })),
  approveHeld: (key) =>
    set((s) => {
      const msg = s.heldMessages.find((m) => messageKey(m) === key);
      if (!msg) return {};
      return {
        heldMessages: s.heldMessages.filter((m) => messageKey(m) !== key),
        messages: [...s.messages, msg].slice(-MAX_MESSAGES),
      };
    }),
  rejectHeld: (key) => set((s) => ({ heldMessages: s.heldMessages.filter((m) => messageKey(m) !== key) })),
  setProviderStatus: (provider, status) =>
    set((s) => ({ providerStatus: { ...s.providerStatus, [provider]: status } })),
  setSendResult: (requestId, results) => set({ lastSendResult: { requestId, results } }),
  setMuted: (muted) => {
    localStorage.setItem("stream_muted", muted ? "1" : "0");
    set({ muted });
  },
  reset: () => set({ messages: [], heldMessages: [], donations: [], providerStatus: {}, lastSendResult: null }),
}));
