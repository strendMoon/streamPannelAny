import { create } from "zustand";

interface UiState {
  /** Свёрнут ли сайдбар (только иконки). */
  sidebarCollapsed: boolean;
  /** Какие группы сайдбара развёрнуты (показывают подпункты). */
  openGroups: Record<string, boolean>;
  toggleSidebar: () => void;
  setSidebarCollapsed: (v: boolean) => void;
  toggleGroup: (id: string) => void;
  openGroup: (id: string) => void;
}

export const useUiStore = create<UiState>((set) => ({
  sidebarCollapsed: false,
  openGroups: {},
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),
  toggleGroup: (id) => set((s) => ({ openGroups: { ...s.openGroups, [id]: !s.openGroups[id] } })),
  openGroup: (id) => set((s) => ({ openGroups: { ...s.openGroups, [id]: true } })),
}));
