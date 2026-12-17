// Общие типы API (DTO/ответы) и вспомогательные утилиты.
// Без рантайм-зависимостей, чтобы пакет можно было использовать
// и в Node-сервисах, и во frontend.

export interface ApiEnvelope<T> {
  ok: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    requestId?: string;
  };
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface UserPublicProfile {
  id: string;
  nickname: string;
  login: string;
  role: "user" | "superadmin";
  status: "active" | "banned";
  bannedUntil?: string | null;
  forcePasswordChange: boolean;
  createdAt: string;
}

// Минимальный набор данных для вещания в OBS-виджет (не содержит ПДн).
export interface WidgetBroadcastContext {
  userId: string;
  widgetId: string;
  chatSettings: Record<string, unknown>;
  widgetConfig: Record<string, unknown>;
}
