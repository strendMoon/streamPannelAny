import { randomUUID } from "node:crypto";
import WebSocket from "ws";
import { ProviderController } from "./base.js";
import type { ModerateAction } from "../lib/contracts.js";

const KICK_API = "https://api.kick.com/public/v1";
const KICK_WEB_API = "https://web.kick.com/api/v1";

/**
 * Kick — чат через realtime-шлюз Kick (Centrifugo WebSocket), отправка и
 * модерация через официальный Kick Dev API (`api.kick.com/public/v1`).
 *
 * Поток:
 *  1. GET /users → broadcaster_user_id.
 *  2. GET /channels?broadcaster_user_id=... → slug канала.
 *  3. https://kick.com/api/v2/channels/<slug> → chatroom_id.
 *  4. POST https://web.kick.com/api/v1/realtime/connection → URL realtime-шлюза.
 *  5. POST .../realtime/auth/connection {client_id} → JWT для подключения.
 *  6. Centrifugo WS (JSON-протокол): connect → subscribe на
 *     "chatrooms.<chatroom_id>.v2" → слушаем публикации
 *     App\Events\ChatMessageEvent.
 *  7. sendMessage → POST /chat (chat:write).
 *  8. moderate → POST/DELETE /moderation/bans (moderation:ban).
 */
export class KickController extends ProviderController {
  private ws: WebSocket | null = null;
  private broadcasterId: number | null = null;
  private chatroomId: number | null = null;
  private clientId: string = randomUUID();
  private keepaliveTimer: NodeJS.Timeout | null = null;
  private lastActivity = 0;
  private intentionalClose = false;
  private readonly headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
    Referer: "https://kick.com",
    "x-app-platform": "web",
    "User-Agent": "Mozilla/5.0",
  };

  async connect(): Promise<void> {
    this.intentionalClose = false;
    this.clientId = randomUUID();

    // 1. Текущий пользователь
    const me = await this.getJson<{ data?: Array<{ user_id?: number; name?: string }> }>("/users");
    const user = me.data?.[0];
    if (!user?.user_id) throw new Error("Kick: не удалось определить пользователя");
    this.broadcasterId = user.user_id;

    // 2. Канал → slug
    const ch = await this.getJson<{ data?: Array<{ slug?: string }> }>(
      `/channels?broadcaster_user_id=${user.user_id}`,
    );
    const slug = ch.data?.[0]?.slug;
    if (!slug) throw new Error("Kick: не удалось определить канал");

    // 3. chatroom id
    this.chatroomId = await this.fetchChatroomId(slug);

    // 4-6. Realtime-шлюз Kick (Centrifugo) и подписка на чат
    await this.connectRealtime(this.chatroomId);
  }

  async disconnect(): Promise<void> {
    this.intentionalClose = true;
    this.clearKeepalive();
    if (this.ws) {
      try {
        this.ws.removeAllListeners();
        this.ws.terminate();
      } catch {
        /* ignore */
      }
      this.ws = null;
    }
  }

  async sendMessage(message: string): Promise<void> {
    if (!this.broadcasterId) throw new Error("Kick: нет broadcaster_user_id");
    const res = await fetch(`${KICK_API}/chat`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        content: message,
        type: "user",
        broadcaster_user_id: this.broadcasterId,
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`Kick send failed (${res.status}): ${body.slice(0, 200)}`);
    }
  }

  override async moderate(
    action: ModerateAction,
    targetUserId: string,
    _targetNickname: string,
    durationSeconds?: number,
  ): Promise<void> {
    if (!this.broadcasterId) throw new Error("Kick: нет broadcaster_user_id");
    const userId = Number(targetUserId);
    if (!Number.isFinite(userId)) throw new Error("Kick: некорректный id пользователя");

    if (action === "unban") {
      const res = await fetch(`${KICK_API}/moderation/bans`, {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${this.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ broadcaster_user_id: this.broadcasterId, user_id: userId }),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        throw new Error(`Kick unban failed (${res.status}): ${body.slice(0, 200)}`);
      }
      return;
    }

    const payload: Record<string, unknown> = {
      broadcaster_user_id: this.broadcasterId,
      user_id: userId,
    };
    if (action === "timeout") {
      // Kick duration — в минутах (1..10080)
      payload.duration = Math.max(1, Math.round((durationSeconds ?? 600) / 60));
    }
    const res = await fetch(`${KICK_API}/moderation/bans`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`Kick ban failed (${res.status}): ${body.slice(0, 200)}`);
    }
  }

  async refreshAccessToken(): Promise<void> {
    if (!this.refreshToken) throw new Error("Kick: нет refresh token");
    const params = new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: this.refreshToken,
      client_id: this.env.KICK_CLIENT_ID,
      client_secret: this.env.KICK_CLIENT_SECRET,
    });
    const res = await fetch("https://id.kick.com/oauth/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: params.toString(),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`Kick refresh failed (${res.status}): ${body.slice(0, 200)}`);
    }
    const json = (await res.json()) as {
      access_token: string;
      refresh_token?: string;
      expires_in?: number;
    };
    this.setTokens({
      accessToken: json.access_token,
      refreshToken: json.refresh_token ?? undefined,
      expiresAt: json.expires_in ? Date.now() + json.expires_in * 1000 : null,
    });
  }

  private async connectRealtime(chatroomId: number): Promise<void> {
    // Определяем URL realtime-шлюза
    const connRes = await fetch(`${KICK_WEB_API}/realtime/connection`, {
      method: "POST",
      headers: { ...this.headers, Authorization: `Bearer ${this.accessToken}` },
      body: JSON.stringify({
        client: { id: this.clientId, type: "web" },
        capabilities: { accepted_providers: [{ provider: "centrifugo" }, { provider: "pusher" }] },
      }),
    });
    if (!connRes.ok) {
      const body = await connRes.text().catch(() => "");
      throw new Error(`Kick realtime connection failed (${connRes.status}): ${body.slice(0, 200)}`);
    }
    const connJson = (await connRes.json()) as {
      data?: {
        connections?: Array<{
          provider?: string;
          credentials?: { url?: string; app_key?: string; cluster?: string };
        }>;
      };
    };
    const centrifugo = connJson.data?.connections?.find(
      (c) => c.provider === "centrifugo" && typeof c.credentials?.url === "string",
    );
    if (!centrifugo?.credentials?.url) {
      throw new Error("Kick: realtime-шлюз не вернул Centrifugo URL");
    }

    // JWT для подключения
    const authRes = await fetch(`${KICK_WEB_API}/realtime/auth/connection`, {
      method: "POST",
      headers: { ...this.headers, Authorization: `Bearer ${this.accessToken}` },
      body: JSON.stringify({ client_id: this.clientId }),
    });
    if (!authRes.ok) {
      const body = await authRes.text().catch(() => "");
      throw new Error(`Kick realtime auth failed (${authRes.status}): ${body.slice(0, 200)}`);
    }
    const authJson = (await authRes.json()) as { data?: { token?: string } };
    const jwt = authJson.data?.token;
    if (!jwt) throw new Error("Kick: не получен токен realtime-подключения");

    const channel = `chatrooms.${chatroomId}.v2`;
    const ws = new WebSocket(centrifugo.credentials.url);
    this.ws = ws;

    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.intentionalClose = true;
        try {
          ws.terminate();
        } catch {
          /* ignore */
        }
        reject(new Error("Kick: таймаут подключения к чату"));
      }, 15_000);

      let settled = false;
      let connected = false;
      let subscribed = false;
      const fail = (err: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        reject(err);
      };
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        resolve();
      };
      const send = (obj: unknown) => {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj) + "\n");
      };

      ws.on("open", () => {
        this.lastActivity = Date.now();
        send({ id: 1, connect: { token: jwt } });
      });

      ws.on("message", (raw) => {
        this.lastActivity = Date.now();
        const text = raw.toString();
        for (const line of text.split("\n")) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          let msg: Record<string, unknown>;
          try {
            msg = JSON.parse(trimmed) as Record<string, unknown>;
          } catch {
            continue;
          }

          // Server ping в протоколе Centrifugo — пустой командой `{}`
          if (Object.keys(msg).length === 0) {
            send({});
            continue;
          }
          if (msg.ping !== undefined) {
            send({});
            continue;
          }

          const id = typeof msg.id === "number" ? msg.id : null;
          if (id === 1 && msg.connect) {
            const reply = msg.connect as { error?: { code?: number; message?: string } };
            if (reply.error) {
              fail(new Error(`Kick realtime connect error: ${JSON.stringify(reply.error)}`));
              return;
            }
            connected = true;
            send({ id: 2, subscribe: { channel } });
            continue;
          }
          if (id === 2 && msg.subscribe) {
            const reply = msg.subscribe as { error?: { code?: number; message?: string } };
            if (reply.error) {
              fail(new Error(`Kick subscribe error: ${JSON.stringify(reply.error)}`));
              return;
            }
            subscribed = true;
            if (connected && subscribed) {
              this.startKeepalive(ws);
              done();
            }
            continue;
          }

          const push = msg.push as
            | { channel?: string; pub?: { data?: { event?: string; data?: unknown } } }
            | undefined;
          const envelope = push?.pub?.data;
          if (envelope && typeof envelope.event === "string") {
            if (envelope.event === "App\\Events\\ChatMessageEvent" && envelope.data) {
              const data =
                typeof envelope.data === "string"
                  ? (JSON.parse(envelope.data) as Record<string, unknown>)
                  : (envelope.data as Record<string, unknown>);
              this.parseChatMessage(data);
            }
          }
        }
      });

      ws.on("error", (err) => {
        fail(err instanceof Error ? err : new Error(String(err)));
      });

      ws.on("close", (code, reason) => {
        this.clearKeepalive();
        if (this.ws === ws) this.ws = null;
        const reasonText = reason?.toString?.() ?? "";
        if (!settled) {
          fail(new Error(`Kick: соединение с чатом закрыто (${code} ${reasonText})`));
          return;
        }
        if (connected && !this.intentionalClose && !this.stopped) {
          // Неожиданный обрыв после успешного подключения — переподключаемся
          this.connected = false;
          this.emitStatus("error", `Kick: соединение закрыто (${code} ${reasonText})`);
          this.scheduleReconnect();
        }
      });
    });
  }

  /** Периодический пинг + watchdog: если от сервера нет кадров > 70с — переподключаемся. */
  private startKeepalive(ws: WebSocket): void {
    this.clearKeepalive();
    this.lastActivity = Date.now();
    this.keepaliveTimer = setInterval(() => {
      if (this.ws !== ws || ws.readyState !== WebSocket.OPEN) return;
      if (Date.now() - this.lastActivity > 70_000) {
        try {
          ws.terminate();
        } catch {
          /* ignore */
        }
        return;
      }
      ws.send("{}\n");
    }, 25_000);
    this.keepaliveTimer.unref?.();
  }

  private clearKeepalive(): void {
    if (this.keepaliveTimer) {
      clearInterval(this.keepaliveTimer);
      this.keepaliveTimer = null;
    }
  }

  private parseChatMessage(data: Record<string, unknown>): void {
    const content = typeof data.content === "string" ? data.content : "";
    const rawSender = (data.sender ?? data.user) as
      | { id?: number | string; username?: string; slug?: string; name?: string }
      | undefined;
    if (!content || !rawSender) return;
    const senderId = rawSender.id ?? "";
    const nickname = rawSender.username ?? rawSender.slug ?? rawSender.name ?? "unknown";
    this.emit("chat", {
      provider: this.provider,
      channelId: String(this.chatroomId ?? ""),
      author: {
        id: String(senderId || nickname),
        nickname: String(nickname),
      },
      text: content,
      sentAt:
        typeof data.created_at === "string" && data.created_at
          ? data.created_at
          : new Date().toISOString(),
    });
  }

  private async fetchChatroomId(slug: string): Promise<number> {
    const res = await fetch(`https://kick.com/api/v2/channels/${encodeURIComponent(slug)}`, {
      headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" },
    });
    if (!res.ok) throw new Error(`Kick: не удалось получить chatroom (${res.status})`);
    const json = (await res.json()) as { chatroom?: { id?: number }; id?: number };
    const id = json.chatroom?.id ?? json.id;
    if (!id) throw new Error("Kick: нет chatroom id");
    return id;
  }

  private async getJson<T>(path: string): Promise<T> {
    const res = await fetch(`${KICK_API}${path}`, {
      headers: { Authorization: `Bearer ${this.accessToken}` },
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`Kick API failed (${res.status}): ${body.slice(0, 200)}`);
    }
    return (await res.json()) as T;
  }
}
