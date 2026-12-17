import type { OAuthProvider, Prisma } from "@prisma/client";
import { getEnv } from "../../config/env.js";

export interface OAuthUserInfo {
  providerUserId: string;
  nickname?: string;
  avatarUrl?: string;
  /** Доп. данные провайдера (имя/ID/ссылка/статистика канала и т.п.) — в профиль. */
  metadata?: Prisma.InputJsonObject;
  /** Ключ потока для рестрима (Kick, при наличии scope streamkey:read). Не попадает в metadata. */
  restreamKey?: string;
}

export interface ProviderConfig {
  provider: OAuthProvider;
  name: string;
  authorizeUrl: string;
  tokenUrl: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  scopes: string[];
  /** Дополнительные параметры authorize-запроса (например, access_type). */
  extraAuthParams?: Record<string, string>;
  /** Способ передачи client-кредов при обмене кода: "body" (default) или "basic" (Authorization-заголовок). */
  tokenAuth?: "body" | "basic";
  /** Использовать PKCE (code_challenge/verifier) — требуется Kick. */
  pkce?: boolean;
  /** Возвращает внешний ID и отображаемое имя по access-токену. */
  fetchUser: (accessToken: string) => Promise<OAuthUserInfo>;
}

async function getJson<T>(url: string, init: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status} от ${url}: ${body.slice(0, 300)}`);
  }
  return (await res.json()) as T;
}

/**
 * Конфигурация провайдеров.
 * Эндпоинты и scopes приведены по актуальной документации; при смене версий
 * API уточняйте их. Все значения берутся из окружения.
 */
export function getProviderConfigs() {
  const env = getEnv();

  const vk: ProviderConfig = {
    provider: "VK_LIVE",
    name: "VK Video Live",
    authorizeUrl: "https://live.vkvideo.ru/app/oauth2/authorize",
    tokenUrl: "https://api.live.vkvideo.ru/oauth/server/token",
    clientId: env.VK_CLIENT_ID,
    clientSecret: env.VK_CLIENT_SECRET,
    redirectUri: env.VK_REDIRECT_URI,
    // Отправка сообщений в чат от имени пользователя (VK Video Live / VK Play Live)
    scopes: ["chat:message:send"],
    // VK Video Live отдаёт токен только через Basic-авторизацию
    tokenAuth: "basic",
    fetchUser: async (token) => {
      const headers = { Authorization: `Bearer ${token}` };
      const json = await getJson<{
        data?: { id?: number | string; nick?: string; avatar_url?: string };
      }>("https://api.live.vkvideo.ru/v1/current_user", { headers });
      const u = json.data ?? {};

      const metadata: Record<string, Prisma.InputJsonValue | null> = {
        avatarUrl: u.avatar_url ?? null,
        displayName: u.nick ?? null,
      };

      // Данные канала (подписчики, описание, статус, верификация)
      if (u.nick) {
        try {
          const ch = await getJson<{
            data?: {
              channel?: {
                id?: number | string;
                nick?: string;
                description?: string;
                status?: string;
                counters?: { subscribers?: number };
              };
              owner?: { is_verified_streamer?: boolean };
            };
          }>(`https://api.live.vkvideo.ru/v1/channel?channel_url=${encodeURIComponent(u.nick)}`, { headers });
          const c = ch.data?.channel;
          if (c) {
            metadata.channelId = c.id != null ? String(c.id) : null;
            metadata.description = c.description ?? null;
            metadata.status = c.status ?? null;
            metadata.subscriberCount = c.counters?.subscribers ?? 0;
            metadata.channelUrl = `https://live.vkvideo.ru/${u.nick}`;
            metadata.isVerifiedStreamer = ch.data?.owner?.is_verified_streamer ?? false;
          }
        } catch {
          /* канал/API может быть недоступен — не ломаем вход */
        }
      }

      return {
        providerUserId: String(u.id ?? ""),
        nickname: u.nick || undefined,
        avatarUrl: u.avatar_url,
        metadata,
      };
    },
  };

  const youtube: ProviderConfig = {
    provider: "YOUTUBE",
    name: "YouTube",
    authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    clientId: env.YOUTUBE_CLIENT_ID,
    clientSecret: env.YOUTUBE_CLIENT_SECRET,
    redirectUri: env.YOUTUBE_REDIRECT_URI,
    // openid/email/profile — идентификация; youtube.readonly/force-ssl — чтение и
    // отправка сообщений LiveChat (YouTube Data API v3).
    scopes: [
      "openid",
      "email",
      "profile",
      "https://www.googleapis.com/auth/youtube.readonly",
      "https://www.googleapis.com/auth/youtube.force-ssl",
    ],
    extraAuthParams: { access_type: "offline", prompt: "consent" },
    fetchUser: async (token) => {
      // 1. Google-аккаунт (sub как строка, чтобы не терять точность больших ID)
      const me = await getJson<{ sub?: string; id?: string | number; name?: string; picture?: string; email?: string }>(
        "https://www.googleapis.com/oauth2/v3/userinfo",
        { headers: { Authorization: `Bearer ${token}` } },
      );
      const providerUserId = String(me.sub ?? me.id ?? "");

      const metadata: Record<string, Prisma.InputJsonValue | null> = { email: me.email ?? null };

      // 2. YouTube-канал авторизованного пользователя (mine=true)
      try {
        const ch = await getJson<{
          items?: Array<{
            id: string;
            snippet?: {
              title?: string;
              description?: string;
              customUrl?: string;
              thumbnails?: { default?: { url?: string }; medium?: { url?: string }; high?: { url?: string } };
            };
            statistics?: {
              subscriberCount?: string;
              videoCount?: string;
              viewCount?: string;
              hiddenSubscriberCount?: boolean;
            };
          }>;
        }>("https://www.googleapis.com/youtube/v3/channels?part=snippet%2Cstatistics&mine=true", {
          headers: { Authorization: `Bearer ${token}` },
        });
        const c = ch.items?.[0];
        if (c) {
          metadata.channelId = c.id;
          metadata.channelTitle = c.snippet?.title ?? null;
          metadata.channelUrl = c.snippet?.customUrl
            ? `https://www.youtube.com/${c.snippet.customUrl}`
            : `https://www.youtube.com/channel/${c.id}`;
          metadata.channelDescription = c.snippet?.description ?? null;
          metadata.avatarUrl = c.snippet?.thumbnails?.high?.url ?? c.snippet?.thumbnails?.default?.url ?? null;
          metadata.subscriberCount = c.statistics?.subscriberCount ? Number(c.statistics.subscriberCount) : 0;
          metadata.videoCount = c.statistics?.videoCount ? Number(c.statistics.videoCount) : 0;
          metadata.viewCount = c.statistics?.viewCount ? Number(c.statistics.viewCount) : 0;
          metadata.hiddenSubscriberCount = c.statistics?.hiddenSubscriberCount ?? false;
        }
      } catch {
        // Канала может быть (или нет прав) — не ломаем вход/привязку
      }

      // 3. Статус активной трансляции YouTube (liveBroadcasts + viewers)
      try {
        const bc = await getJson<{
          items?: Array<{
            id: string;
            snippet?: { title?: string; liveBroadcastContent?: string };
            status?: { lifeCycleStatus?: string } | string;
          }>;
        }>("https://www.googleapis.com/youtube/v3/liveBroadcasts?part=id%2Csnippet%2Cstatus&mine=true", {
          headers: { Authorization: `Bearer ${token}` },
        });
        const active = bc.items?.find((b) => {
          const st = typeof b.status === "string" ? b.status : b.status?.lifeCycleStatus;
          return st === "live" || b.snippet?.liveBroadcastContent === "live";
        });
        if (active) {
          metadata.isLive = true;
          metadata.streamTitle = active.snippet?.title ?? null;
          let viewers = 0;
          let startedAt: string | null = null;
          try {
            const v = await getJson<{
              items?: Array<{
                liveStreamingDetails?: { concurrentViewers?: string; actualStartTime?: string };
              }>;
            }>(`https://www.googleapis.com/youtube/v3/videos?part=liveStreamingDetails&id=${active.id}`, {
              headers: { Authorization: `Bearer ${token}` },
            });
            const d = v.items?.[0]?.liveStreamingDetails;
            viewers = d?.concurrentViewers ? Number(d.concurrentViewers) : 0;
            startedAt = d?.actualStartTime ?? null;
          } catch {
            /* viewers не критичны */
          }
          metadata.viewerCount = viewers;
          metadata.streamStartedAt = startedAt;
        } else {
          metadata.isLive = false;
          metadata.viewerCount = 0;
        }
      } catch {
        /* liveBroadcasts API может быть недоступен — не ломаем вход */
      }

      return {
        providerUserId,
        nickname: (metadata.channelTitle as string | undefined) ?? me.name,
        avatarUrl: (metadata.avatarUrl as string | undefined) ?? me.picture,
        metadata,
      };
    },
  };

  const twitch: ProviderConfig = {
    provider: "TWITCH",
    name: "Twitch",
    authorizeUrl: "https://id.twitch.tv/oauth2/authorize",
    tokenUrl: "https://id.twitch.tv/oauth2/token",
    clientId: env.TWITCH_CLIENT_ID,
    clientSecret: env.TWITCH_CLIENT_SECRET,
    redirectUri: env.TWITCH_REDIRECT_URI,
    // chat:read + chat:edit (альтернатива — user:write:chat)
    scopes: ["chat:read", "chat:edit"],
    fetchUser: async (token) => {
      const headers = { Authorization: `Bearer ${token}`, "Client-Id": env.TWITCH_CLIENT_ID };
      const json = await getJson<{
        data?: Array<{
          id: string;
          login?: string;
          display_name?: string;
          profile_image_url?: string;
          description?: string;
          view_count?: number;
          broadcaster_type?: string;
          created_at?: string;
        }>;
      }>("https://api.twitch.tv/helix/users", { headers });
      const u = json.data?.[0];
      if (!u) throw new Error("Twitch userinfo: пустой ответ");
      const displayName = u.display_name ?? u.login ?? null;

      // Количество подписчиков (followers)
      let followers = 0;
      try {
        const f = await getJson<{ total?: number }>(
          `https://api.twitch.tv/helix/users/follows?to_id=${u.id}&first=1`,
          { headers },
        );
        followers = f.total ?? 0;
      } catch {
        /* не критично */
      }

      // Статус активной трансляции Twitch (viewers, title, category)
      let isLive = false;
      let viewerCount = 0;
      let streamTitle: string | null = null;
      let category: string | null = null;
      let streamStartedAt: string | null = null;
      try {
        if (u.login) {
          const st = await getJson<{
            data?: Array<{
              type?: string;
              title?: string;
              viewer_count?: number;
              game_name?: string;
              started_at?: string;
              language?: string;
            }>;
          }>(`https://api.twitch.tv/helix/streams?user_login=${encodeURIComponent(u.login)}`, { headers });
          const live = st.data?.[0];
          if (live) {
            isLive = true;
            viewerCount = live.viewer_count ?? 0;
            streamTitle = live.title ?? null;
            category = live.game_name ?? null;
            streamStartedAt = live.started_at ?? null;
          }
        }
      } catch {
        /* /streams может быть недоступен — не ломаем вход */
      }

      return {
        providerUserId: u.id,
        nickname: displayName || undefined,
        avatarUrl: u.profile_image_url,
        metadata: {
          avatarUrl: u.profile_image_url ?? null,
          displayName,
          login: u.login ?? null,
          description: u.description ?? null,
          viewCount: u.view_count ?? 0,
          broadcasterType: u.broadcaster_type ?? null,
          followers,
          createdAt: u.created_at ?? null,
          channelUrl: u.login ? `https://www.twitch.tv/${u.login}` : null,
          isLive,
          viewerCount,
          streamTitle,
          category,
          streamStartedAt,
        },
      };
    },
  };

  const donationAlerts: ProviderConfig = {
    provider: "DONATIONALERTS",
    name: "DonationAlerts",
    authorizeUrl: "https://www.donationalerts.com/oauth/authorize",
    tokenUrl: "https://www.donationalerts.com/oauth/token",
    clientId: env.DONATIONALERTS_CLIENT_ID,
    clientSecret: env.DONATIONALERTS_CLIENT_SECRET,
    redirectUri: env.DONATIONALERTS_REDIRECT_URI,
    // Чтение донатов + подписка на Centrifugo (сокет)
    scopes: ["oauth-user-show", "oauth-donation-subscribe", "oauth-donation-index"],
    fetchUser: async (token) => {
      const json = await getJson<{ data?: { id: number | string; name?: string; avatar?: string } }>(
        "https://www.donationalerts.com/api/v1/user/oauth",
        { headers: { Authorization: `Bearer ${token}` } },
      );
      const u = json.data;
      if (!u) throw new Error("DonationAlerts userinfo: пустой ответ");
      return {
        providerUserId: String(u.id),
        nickname: u.name,
        avatarUrl: u.avatar,
        metadata: { avatarUrl: u.avatar ?? null, displayName: u.name ?? null },
      };
    },
  };

  const kick: ProviderConfig = {
    provider: "KICK",
    name: "Kick",
    authorizeUrl: "https://id.kick.com/oauth/authorize",
    tokenUrl: "https://id.kick.com/oauth/token",
    clientId: env.KICK_CLIENT_ID,
    clientSecret: env.KICK_CLIENT_SECRET,
    redirectUri: env.KICK_REDIRECT_URI,
    scopes: [
      "user:read",
      "channel:read",
      "chat:write",
      "events:subscribe",
      "moderation:ban",
      "moderation:chat_message:manage",
      "streamkey:read",
    ],
    // Kick требует PKCE (code_challenge + code_verifier)
    pkce: true,
    fetchUser: async (token) => {
      const headers = { Authorization: `Bearer ${token}` };
      const json = await getJson<{
        data?: Array<{
          user_id?: number | string;
          name?: string;
          email?: string;
          profile_picture?: string;
        }>;
      }>("https://api.kick.com/public/v1/users", { headers });
      const u = json.data?.[0];
      if (!u) throw new Error("Kick userinfo: пустой ответ");
      const displayName = u.name ?? null;

      const metadata: Record<string, Prisma.InputJsonValue | null> = {
        avatarUrl: u.profile_picture ?? null,
        displayName,
        email: u.email ?? null,
      };

      // Данные канала (slug, описание, категория, эфир, подписчики, ключ потока)
      let restreamKey: string | undefined;
      try {
        const ch = await getJson<{
          data?: Array<{
            slug?: string;
            stream_title?: string;
            channel_description?: string;
            active_subscribers_count?: number;
            category?: { name?: string } | null;
            stream?: { is_live?: boolean; viewer_count?: number; key?: string; url?: string } | null;
          }>;
        }>(`https://api.kick.com/public/v1/channels?broadcaster_user_id=${u.user_id}`, { headers });
        const c = ch.data?.[0];
        if (c) {
          metadata.slug = c.slug ?? null;
          metadata.channelUrl = c.slug ? `https://kick.com/${c.slug}` : null;
          metadata.description = c.channel_description ?? null;
          metadata.streamTitle = c.stream_title ?? null;
          metadata.category = c.category?.name ?? null;
          metadata.isLive = c.stream?.is_live ?? false;
          metadata.viewerCount = c.stream?.viewer_count ?? 0;
          metadata.subscriberCount = c.active_subscribers_count ?? 0;
          if (typeof c.stream?.key === "string" && c.stream.key.trim().length > 0) {
            restreamKey = c.stream.key.trim();
          }
        }
      } catch {
        /* канал/API может быть недоступен — не ломаем вход */
      }

      return {
        providerUserId: String(u.user_id ?? ""),
        nickname: displayName || undefined,
        avatarUrl: u.profile_picture,
        metadata,
        restreamKey,
      };
    },
  };

  return {
    VK_LIVE: vk,
    YOUTUBE: youtube,
    TWITCH: twitch,
    DONATIONALERTS: donationAlerts,
    KICK: kick,
  } as const satisfies Record<OAuthProvider, ProviderConfig>;
}

export type ProviderConfigs = ReturnType<typeof getProviderConfigs>;
