import { useToastStore, type ToastLevel } from "../store/toast";
import { useNotificationStore } from "../store/notifications";

export interface NotificationEvent {
  id: string;
  type: string;
  level: ToastLevel;
  title: string;
  message: string | null;
  read: boolean;
  createdAt: string;
}

/** Приём события `notification` из Socket.io → тост + счётчик «колокольчика». */
export function handleNotification(n: NotificationEvent): void {
  useToastStore.getState().push({
    title: n.title,
    message: n.message,
    level: n.level,
  });
  useNotificationStore.getState().addIncoming(n);
}

/** Показ ошибки в виде тоста (для глобальной обработки ошибок API). */
export function notifyError(title: string, message?: string): void {
  useToastStore.getState().push({ title, message: message ?? null, level: "error" });
}

/** Показ успеха в виде тоста. */
export function notifySuccess(title: string, message?: string): void {
  useToastStore.getState().push({ title, message: message ?? null, level: "success" });
}
