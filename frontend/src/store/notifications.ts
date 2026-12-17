import { create } from "zustand";
import type { ToastLevel } from "./toast";

export interface NotificationItem {
  id: string;
  type: string;
  level: ToastLevel;
  title: string;
  message: string | null;
  read: boolean;
  createdAt: string;
}

interface NotificationState {
  /** Непрочитанные уведомления (для «колокольчика»), новые сверху. */
  unread: NotificationItem[];
  unreadCount: number;
  setFromServer: (items: NotificationItem[], unread: number) => void;
  /** Добавить входящее (живое) уведомление — инкремент счётчика. */
  addIncoming: (n: NotificationItem) => void;
  /** Пометить все прочитанными (очистить). */
  clearAll: () => void;
}

export const useNotificationStore = create<NotificationState>((set) => ({
  unread: [],
  unreadCount: 0,
  setFromServer: (items, unreadCount) =>
    set({ unread: items.filter((n) => !n.read), unreadCount }),
  addIncoming: (n) =>
    set((s) => {
      if (s.unread.some((x) => x.id === n.id)) return {};
      return {
        unread: [n, ...s.unread].slice(0, 50),
        unreadCount: s.unreadCount + 1,
      };
    }),
  clearAll: () => set({ unread: [], unreadCount: 0 }),
}));
