import WebSocket from "ws";
import { ProviderController } from "./base.js";

const VK_API = "https://api.live.vkvideo.ru";
const VK_WS_URL = "wss://pubsub.live.vkvideo.ru/connection/websocket?cf_protocol_version=v2";

/**
 * VK Video Live (бывш. VK Play Live) — чат по WebSocket (PubSub / Centrifugo-подобный).
 *
 * Поток:
 *  1. GET /v1/current_user → id, nick, avatar_url.
 *  2. GET /v1/channel?channel_url=<nick> → web_socket_channels.chat (имя чат-канала).
 *  3. GET /v1/websocket/token → токен подключения к PubSub.
 *  4. WebSocket → connect {connect:{token,name},id}.
 *  5. GET /v1/websocket/subscription_token?channels=<chat> → токен подписки.
 *  6. subscribe {subscribe:{channel,token},id}.
 *  7. Читаем push-события сообщений чата; отправка — publish в чат-канал.
 */
export class VkLiveController extends ProviderController {
  private ws: WebSocket | null = null;
  private chatChannel: string | null = null;
  private chatSubscriptionToken: string | null = null;
  private msgId = 1;

  async connect(): Promise<void> {
    // 1. Текущий пользователь (для никнейма канала)
    const user = await this.getJson<{ data?: { nick?: string } }>("/v1/current_user");
    const nick = user.data?.nick;
    if (!nick) throw new Error("VK Live: не удалось определить канал пользователя");

    // 2. Инфо канала → имя WebSocket-канала чата
    const ch = await this.getJson<{
      data?: { channel?: { web_socket_channels?: { chat?: string } } };
    }>(`/v1/channel?channel_url=${encodeURIComponent(nick)}`);
    const chat = ch.data?.channel?.web_socket_channels?.chat;
    if (!chat) throw new Error("VK Live: нет имени chat-канала");

    // 3. Токен подключения к PubSub
    const wsToken = await this.getJson<{ data?: { token?: string } }>("/v1/websocket/token");
    const connectToken = wsToken.data?.token;
    if (!connectToken) throw new Error("VK Live: нет токена WebSocket");

    this.chatChannel = chat;

    const ws = new WebSocket(VK_WS_URL, { headers: { Origin: "https://live.vkvideo.ru" } });
    this.ws = ws;

    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => {
        ws.terminate();
        reject(new Error("VK Live: таймаут подключения к чату"));
      }, 15_000);

      let settled = false;
      const fail = (err: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        reject(err);
      };

      ws.on("open", () => {
        ws.send(JSON.stringify({ connect: { token: connectToken, name: "js" }, id: this.nextId() }));
      });

      ws.on("message", (raw) => {
        try {
          const msg = JSON.parse(raw.toString());

          // Ответ на connect → подписываемся на чат-канал
          if (msg.id && msg.id > 0 && !this.chatSubscriptionToken && msg.result !== undefined) {
            void this.subscribeChat(ws, chat).catch(fail);
          }

          // Сообщение чата (push)
          if (msg.push?.pub?.data) {
            this.parseMessage(msg.push.pub.data);
          }

          // Подтверждение подписки → подключены
          if (this.chatSubscriptionToken && msg.id && !settled) {
            settled = true;
            clearTimeout(timeout);
            resolve();
          }
        } catch {
          /* невалидный кадр — пропускаем */
        }
      });

      ws.on("error", fail);
      ws.on("close", () => {
        this.connected = false;
        fail(new Error("VK Live: соединение с чатом закрыто"));
      });
    });
  }

  async disconnect(): Promise<void> {
    if (this.ws) {
      this.ws.terminate();
      this.ws = null;
    }
  }

  async sendMessage(message: string): Promise<void> {
    if (!this.ws || !this.connected || !this.chatChannel) {
      throw new Error("VK Live: нет активного соединения с чатом");
    }
    // Отправка сообщения: publish в чат-канал
    this.ws.send(
      JSON.stringify({
        publish: {
          channel: this.chatChannel,
          data: {
            type: "message",
            data: { data: [{ type: "text", content: [message] }] },
          },
        },
        id: this.nextId(),
      }),
    );
  }

  async refreshAccessToken(): Promise<void> {
    if (!this.refreshToken) throw new Error("VK Live: нет refresh token");
    const basic = Buffer.from(`${this.env.VK_CLIENT_ID}:${this.env.VK_CLIENT_SECRET}`).toString("base64");
    const params = new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: this.refreshToken,
    });
    const res = await fetch(`${VK_API}/oauth/server/token`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${basic}`,
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: params.toString(),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`VK Live refresh failed (${res.status}): ${body.slice(0, 200)}`);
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

  private async subscribeChat(ws: WebSocket, chat: string): Promise<void> {
    const sub = await this.getJson<{ data?: { channel_tokens?: Array<{ channel: string; token: string }> } }>(
      `/v1/websocket/subscription_token?channels=${encodeURIComponent(chat)}`,
    );
    const token = sub.data?.channel_tokens?.find((c) => c.channel === chat)?.token;
    if (!token) throw new Error("VK Live: нет токена подписки на чат");
    this.chatSubscriptionToken = token;
    ws.send(JSON.stringify({ subscribe: { channel: chat, token }, id: this.nextId() }));
  }

  private parseMessage(pubData: Record<string, unknown>): void {
    // pubData: { type: "message", data: { id, author, createdAt, data: [...] } }
    if (pubData.type !== "message") return;
    const msg = pubData.data as Record<string, unknown> | undefined;
    if (!msg) return;

    const author = msg.author as { id?: number | string; displayName?: string } | undefined;
    const parts = msg.data as Array<{ type?: string; content?: unknown }> | undefined;

    let text = "";
    if (Array.isArray(parts)) {
      for (const part of parts) {
        if (part.type === "text" && Array.isArray(part.content) && part.content.length > 0) {
          text += String(part.content[0]);
        }
      }
    }
    const trimmed = text.trim();
    if (!trimmed) return;

    this.emit("chat", {
      provider: this.provider,
      channelId: this.chatChannel ?? "",
      author: {
        id: String(author?.id ?? "unknown"),
        nickname: author?.displayName ?? "unknown",
      },
      text: trimmed,
      sentAt: new Date().toISOString(),
    });
  }

  private nextId(): number {
    return this.msgId++;
  }

  private async getJson<T>(path: string): Promise<T> {
    const res = await fetch(`${VK_API}${path}`, {
      headers: { Authorization: `Bearer ${this.accessToken}` },
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`VK Live API failed (${res.status}): ${body.slice(0, 200)}`);
    }
    return (await res.json()) as T;
  }
}
