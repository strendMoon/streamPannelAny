import { api } from "../lib/api";
import type { Profile } from "../types";

export async function getProfile(): Promise<Profile> {
  const res = await api.get("/api/profile");
  return res.data.data as Profile;
}

/** Обновляет метаданные подключённых платформ (Twitch/VK/YouTube) свежими данными. */
export async function refreshPlatformData(): Promise<Profile> {
  const res = await api.post("/api/profile/refresh-data");
  return res.data.data as Profile;
}

export async function reissueToken(): Promise<{ obsWidgetToken: string; obsChatUrl: string; obsAlertsUrl: string }> {
  const res = await api.post("/api/profile/reissue-token");
  return res.data.data;
}

export async function unlinkProvider(provider: string): Promise<void> {
  await api.delete(`/api/profile/oauth/${provider}`);
}

/** Возвращает authorize-URL для привязки платформы к текущему профилю. */
export async function linkProvider(provider: string): Promise<string> {
  const res = await api.post(`/api/oauth/${provider}/link`, {
    redirect: `${window.location.origin}/settings/profile`,
  });
  return res.data.data.url as string;
}

export async function deleteAccount(): Promise<void> {
  await api.delete("/api/profile");
}
