import { create } from "zustand";
import type { LayoutConfig } from "../types";
import { getLayout, updateLayout, resetLayout } from "../api/workshop";

interface WorkshopState {
  layout: LayoutConfig | null;
  loading: boolean;
  load: () => Promise<void>;
  setVisible: (id: string, visible: boolean) => Promise<void>;
  applyLayout: (layout: LayoutConfig) => void;
  saveLayout: (layout: LayoutConfig) => Promise<void>;
  reset: () => Promise<void>;
}

export const useWorkshopStore = create<WorkshopState>((set, get) => ({
  layout: null,
  loading: false,
  load: async () => {
    set({ loading: true });
    try {
      const layout = await getLayout();
      set({ layout });
    } finally {
      set({ loading: false });
    }
  },
  setVisible: async (id, visible) => {
    const layout = get().layout;
    if (!layout) return;
    const next = { ...layout, [id]: { ...layout[id], visible } };
    set({ layout: next });
    try {
      await updateLayout({ [id]: { ...next[id] } });
    } catch {
      /* не критично */
    }
  },
  applyLayout: (layout) => set({ layout }),
  saveLayout: async (layout) => {
    set({ layout });
    try {
      await updateLayout(layout);
    } catch {
      /* не критично */
    }
  },
  reset: async () => {
    const layout = await resetLayout();
    set({ layout });
  },
}));
