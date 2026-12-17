import { create } from "zustand";
import type { DonationAlertsSettings, WidgetEmbedSettings } from "../types";

export const DEFAULT_DONATION_SETTINGS: DonationAlertsSettings = {
  showName: true,
  showMessage: true,
  showAmount: true,
  fontSize: 20,
  fontColor: "#ffffff",
  accentColor: "#9146ff",
  width: 400,
  height: 300,
};

export function defaultEmbedSettings(widgetId?: string): WidgetEmbedSettings {
  const base: WidgetEmbedSettings = {
    bgOpacity: 0,
    fontSize: 20,
    width: 400,
    height: 600,
    textAlign: "left",
    verticalAlign: "bottom",
    nicknameColor: "#ffffff",
    textColor: "#ffffff",
    showEmojis: true,
  };
  if (widgetId === "donation_feed") {
    return { ...base, bgOpacity: 30, width: 420, height: 300, textAlign: "center", verticalAlign: "middle" };
  }
  if (widgetId === "control_panel") {
    return { ...base, width: 420, height: 420 };
  }
  if (widgetId?.startsWith("preview_")) {
    return { ...base, width: 640, height: 360, textAlign: "center", verticalAlign: "middle" };
  }
  return base;
}

interface WidgetsState {
  donationSettings: DonationAlertsSettings;
  embedSettings: Record<string, WidgetEmbedSettings>;
  setDonationSettings: (s: DonationAlertsSettings) => void;
  setEmbedSettings: (map: Record<string, WidgetEmbedSettings>) => void;
}

export const useWidgetsStore = create<WidgetsState>((set) => ({
  donationSettings: DEFAULT_DONATION_SETTINGS,
  embedSettings: {},
  setDonationSettings: (donationSettings) => set({ donationSettings }),
  setEmbedSettings: (map) =>
    set((s) => ({ embedSettings: { ...s.embedSettings, ...map } })),
}));
