import { api } from "../lib/api";
import type { NotificationItem } from "../store/notifications";

export async function getNotifications(): Promise<{ items: NotificationItem[]; unread: number }> {
  const res = await api.get("/api/notifications");
  return res.data.data as { items: NotificationItem[]; unread: number };
}

export async function markAllRead(): Promise<void> {
  await api.post("/api/notifications/read-all");
}

export async function markRead(id: string): Promise<void> {
  await api.post(`/api/notifications/${id}/read`);
}
