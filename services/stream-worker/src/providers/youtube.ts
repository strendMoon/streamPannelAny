import { ProviderController } from "./base.js";
import { refreshOAuthToken } from "../lib/oauth.js";
import type { ModerateAction } from "../lib/contracts.js";

const YT_API = "https://www.googleapis.com/youtube/v3";
const POLL_INTERVAL_MS = 5000;

/**
 * YouTube — чат LiveChat через Data API v3 (polling списка сообщений
 * + liveChatMessages.insert для отправки).
 */
export class YoutubeController extends ProviderController {
  private liveChatId: string | null = null;
  private pollTimer: NodeJS.Timeout | null = null;
  private lastSeen: Record<string, boolean> = {};

  async connect(): Promise<void> {
    this.liveChatId = await this.fetchLiveChatId();
    await this.poll();
    this.pollTimer = setInterval(() => void this.poll().catch(() => {}), POLL_INTERVAL_MS);
    this.pollTimer.unref?.();
  }

  async disconnect(): Promise<void> {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  async sendMessage(message: string): Promise<void> {
    if (!this.liveChatId) throw new Error("YouTube: нет активного liveChatId");
    const params = new URLSearchParams({ part: "snippet" });
    const res = await fetch(`${YT_API}/liveChatMessages?${params.toString()}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        snippet: {
          liveChatId: this.liveChatId,
          type: "textMessageEvent",
          textMessageDetails: { messageText: message },
        },
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`YouTube send failed (${res.status}): ${body.slice(0, 200)}`);
    }
  }

  override async moderate(
    action: ModerateAction,
    targetUserId: string,
    _targetNickname: string,
    durationSeconds?: number,
  ): Promise<void> {
    if (!this.liveChatId) throw new Error("YouTube: нет активного liveChatId");
    if (action === "unban") {
      // Разбан требует ID бана (liveChatBans.list → delete) — упрощённо не поддерживаем
      throw new Error("YouTube: разбан через этот интерфейс не поддерживается");
    }
    const isPermanent = action === "ban";
    const res = await fetch(`${YT_API}/liveChatBans?part=snippet`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        snippet: {
          liveChatId: this.liveChatId,
          type: isPermanent ? "permanent" : "temporary",
          bannedUserDetails: { channelId: targetUserId },
          ...(isPermanent ? {} : { banDurationSeconds: durationSeconds ?? 600 }),
        },
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`YouTube ban failed (${res.status}): ${body.slice(0, 200)}`);
    }
  }

  async refreshAccessToken(): Promise<void> {
    if (!this.refreshToken) throw new Error("YouTube: нет refresh token");
    const t = await refreshOAuthToken({
      tokenUrl: "https://oauth2.googleapis.com/token",
      clientId: this.env.YOUTUBE_CLIENT_ID,
      clientSecret: this.env.YOUTUBE_CLIENT_SECRET,
      refreshToken: this.refreshToken,
    });
    this.setTokens(t);
  }

  private async fetchLiveChatId(): Promise<string> {
    // 1. Эфиры стримера (mine=true). `broadcastStatus` несовместим с `mine`,
    //    поэтому фильтруем активный эфир на клиенте по полю status.
    // 2. liveStreamingDetails.activeLiveChatId через videos.list
    const broadcasts = await this.getJson<{ items?: Array<{ id: string; status?: string }> }>(
      `${YT_API}/liveBroadcasts?part=id,status&mine=true`,
    );
    const active = broadcasts.items?.find((b) => b.status === "live") ?? broadcasts.items?.[0];
    const broadcastId = active?.id;
    if (!broadcastId) throw new Error("YouTube: нет активного эфира");

    const video = await this.getJson<{
      items?: Array<{ liveStreamingDetails?: { activeLiveChatId?: string } }>;
    }>(`${YT_API}/videos?part=liveStreamingDetails&id=${broadcastId}`);

    const liveChatId = video.items?.[0]?.liveStreamingDetails?.activeLiveChatId;
    if (!liveChatId) throw new Error("YouTube: нет activeLiveChatId");
    return liveChatId;
  }

  private async poll(): Promise<void> {
    if (!this.liveChatId) return;
    const res = await this.getJson<{
      items?: Array<{
        id: string;
        snippet?: {
          displayMessage?: string;
          authorChannelId?: { value?: string };
          authorDisplayName?: string;
          publishedAt?: string;
        };
      }>;
    }>(`${YT_API}/liveChatMessages?part=snippet&liveChatId=${this.liveChatId}&maxResults=200`);

    for (const item of res.items ?? []) {
      if (this.lastSeen[item.id]) continue;
      this.lastSeen[item.id] = true;
      const text = item.snippet?.displayMessage;
      if (!text) continue;
      this.emit("chat", {
        provider: this.provider,
        channelId: this.liveChatId,
        author: {
          id: item.snippet?.authorChannelId?.value ?? "unknown",
          nickname: item.snippet?.authorDisplayName ?? "unknown",
        },
        text,
        sentAt: item.snippet?.publishedAt ?? new Date().toISOString(),
      });
    }
  }

  private async getJson<T>(url: string): Promise<T> {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${this.accessToken}` } });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`YouTube API failed (${res.status}): ${body.slice(0, 200)}`);
    }
    return (await res.json()) as T;
  }
}
