import { create } from "zustand";
import { getProfile } from "../api/profile";
import type { OAuthConnection, PlatformFlags } from "../types";

interface ProfileState {
  platforms: PlatformFlags;
  /** Аватар из первого авторизованного внешнего сервиса (или null). */
  avatarUrl: string | null;
  loaded: boolean;
  load: () => Promise<void>;
}

export const useProfileStore = create<ProfileState>((set) => ({
  platforms: { vkLive: false, youtube: false, twitch: false, donationalerts: false, kick: false },
  avatarUrl: null,
  loaded: false,
  load: async () => {
    try {
      const p = await getProfile();
      const avatarUrl = firstAvatar(p.connections);
      set({ platforms: p.platforms, avatarUrl, loaded: true });
    } catch {
      /* не критично */
    }
  },
}));

function firstAvatar(connections: OAuthConnection[]): string | null {
  for (const c of connections) {
    const url = c.metadata?.avatarUrl;
    if (typeof url === "string" && url.length > 0) return url;
  }
  return null;
}
