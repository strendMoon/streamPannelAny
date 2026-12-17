// =============================================================================
// «Мастерская»: модули дашборда и их раскладка (x, y, w, h, visible).
// Сетка — 12 колонок. Используется и фронтендом (react-grid-layout),
// и бэкендом (валидация/нормализация). Зеркало: api-gateway/src/lib/layout.ts.
// =============================================================================

export const LAYOUT_MODULES = [
  "unified_chat", // Единый чат
  "chat_vk_live", // Чат VK Live
  "chat_youtube", // Чат YouTube
  "chat_twitch", // Чат Twitch
  "chat_kick", // Чат Kick
  "donation_feed", // Лента донатов
  "control_panel", // Статусы трансляции
  "preview_obs", // Предпросмотр потока OBS
  "preview_twitch", // Предпросмотр трансляции Twitch
  "preview_youtube", // Предпросмотр трансляции YouTube
  "preview_kick", // Предпросмотр трансляции Kick
  "preview_vk_live", // Предпросмотр трансляции VK Live
] as const;

export type LayoutModuleId = (typeof LAYOUT_MODULES)[number];

export interface LayoutModule {
  x: number;
  y: number;
  w: number;
  h: number;
  visible: boolean;
}

export type LayoutConfig = Record<LayoutModuleId, LayoutModule>;

export const LAYOUT_GRID = {
  columns: 12,
  rowHeight: 60,
} as const;

/** Предустановленная раскладка по умолчанию (сетка 12 колонок). */
export const DEFAULT_LAYOUT_CONFIG: LayoutConfig = {
  unified_chat: { x: 0, y: 0, w: 6, h: 9, visible: true },
  donation_feed: { x: 6, y: 0, w: 6, h: 7, visible: true },
  control_panel: { x: 6, y: 7, w: 6, h: 5, visible: false },
  chat_vk_live: { x: 0, y: 9, w: 4, h: 6, visible: true },
  chat_youtube: { x: 4, y: 9, w: 4, h: 6, visible: true },
  chat_twitch: { x: 8, y: 9, w: 4, h: 6, visible: true },
  chat_kick: { x: 0, y: 15, w: 4, h: 6, visible: true },
  preview_obs: { x: 0, y: 21, w: 4, h: 6, visible: true },
  preview_twitch: { x: 4, y: 21, w: 4, h: 6, visible: true },
  preview_youtube: { x: 8, y: 21, w: 4, h: 6, visible: true },
  preview_kick: { x: 0, y: 27, w: 4, h: 6, visible: true },
  preview_vk_live: { x: 4, y: 27, w: 4, h: 6, visible: true },
};
