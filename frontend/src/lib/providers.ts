import type { Provider } from "../types";

export const PROVIDER_META: Record<Provider, { label: string; short: string; color: string }> = {
  vk_live: { label: "VK Live", short: "VK", color: "#0077FF" },
  youtube: { label: "YouTube", short: "YT", color: "#FF0000" },
  twitch: { label: "Twitch", short: "TW", color: "#9146FF" },
  donationalerts: { label: "DonationAlerts", short: "DA", color: "#F59E0B" },
  kick: { label: "Kick", short: "KK", color: "#53FC18" },
};

export const CHAT_PLATFORMS: Provider[] = ["vk_live", "youtube", "twitch", "kick"];

export const MODULE_META: Record<string, { title: string; minW: number; minH: number }> = {
  unified_chat: { title: "Единый чат", minW: 4, minH: 4 },
  chat_vk_live: { title: "Чат VK Live", minW: 3, minH: 3 },
  chat_youtube: { title: "Чат YouTube", minW: 3, minH: 3 },
  chat_twitch: { title: "Чат Twitch", minW: 3, minH: 3 },
  chat_kick: { title: "Чат Kick", minW: 3, minH: 3 },
  donation_feed: { title: "Донаты", minW: 3, minH: 4 },
  control_panel: { title: "Статусы трансляции", minW: 3, minH: 5 },
  preview_obs: { title: "Предпросмотр трансляции (OBS)", minW: 3, minH: 4 },
  preview_twitch: { title: "Предпросмотр трансляции Twitch", minW: 3, minH: 4 },
  preview_youtube: { title: "Предпросмотр трансляции YouTube", minW: 3, minH: 4 },
  preview_kick: { title: "Предпросмотр трансляции Kick", minW: 3, minH: 4 },
  preview_vk_live: { title: "Предпросмотр трансляции VK Live", minW: 3, minH: 4 },
};

export const PLATFORM_LABELS: Record<Provider, string> = {
  vk_live: "VK Live",
  youtube: "YouTube",
  twitch: "Twitch",
  donationalerts: "DonationAlerts",
  kick: "Kick",
};
