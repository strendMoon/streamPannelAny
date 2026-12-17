import { api } from "../lib/api";
import type { WidgetEmbedSettings, WidgetEmbedSettingsResponse, WidgetSettings } from "../types";

export async function getWidgetSettings(): Promise<WidgetSettings> {
  const res = await api.get("/api/widgets/settings");
  return res.data.data as WidgetSettings;
}

export async function updateWidgetSettings(patch: WidgetSettings): Promise<WidgetSettings> {
  const res = await api.put("/api/widgets/settings", patch);
  return res.data.data as WidgetSettings;
}

export async function getWidgetEmbedSettings(widgetId: string): Promise<WidgetEmbedSettingsResponse> {
  const res = await api.get(`/api/widgets/embed/${widgetId}`);
  return res.data.data as WidgetEmbedSettingsResponse;
}

export async function updateWidgetEmbedSettings(
  widgetId: string,
  patch: Partial<WidgetEmbedSettings>,
): Promise<WidgetEmbedSettingsResponse> {
  const res = await api.put(`/api/widgets/embed/${widgetId}`, patch);
  return res.data.data as WidgetEmbedSettingsResponse;
}
