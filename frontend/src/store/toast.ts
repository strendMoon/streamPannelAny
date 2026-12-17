import { create } from "zustand";

export type ToastLevel = "info" | "success" | "warning" | "error";

export interface Toast {
  id: string;
  title: string;
  message: string | null;
  level: ToastLevel;
}

interface ToastState {
  toasts: Toast[];
  push: (t: { title: string; message?: string | null; level?: ToastLevel }) => void;
  dismiss: (id: string) => void;
  clearAll: () => void;
}

const MAX_TOASTS = 5;
const AUTO_DISMISS_MS = 5000;

let counter = 0;
const nextId = () => `toast_${Date.now()}_${counter++}`;

export const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  push: (t) => {
    const id = nextId();
    set((s) => ({
      toasts: [...s.toasts, { id, title: t.title, message: t.message ?? null, level: t.level ?? "info" }].slice(
        -MAX_TOASTS,
      ),
    }));
    setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) }));
    }, AUTO_DISMISS_MS);
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })),
  clearAll: () => set({ toasts: [] }),
}));
