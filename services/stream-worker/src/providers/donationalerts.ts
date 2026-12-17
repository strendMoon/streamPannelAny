import WebSocket from "ws";
import { ProviderController } from "./base.js";

const CENTRIFUGO_WS_URL = "wss://centrifugo.donationalerts.com/connection/websocket";
const DA_API = "https://www.donationalerts.com/api/v1";
const DA_SCOPES = "oauth-user-show oauth-donation-subscribe oauth-donation-index";

/**
 * DonationAlerts — донаты по Centrifugo (WebSocket, push).
 * Отправка сообщений в чат не поддерживается (платформа — только донаты).
 *
 * Актуальный поток (см. apidoc DonationAlerts):
 *  1. GET /api/v1/user/oauth → id пользователя + socket_connection_token.
 *  2. WebSocket → wss://centrifugo.donationalerts.com/connection/websocket,
 *     отправляем { params: { token: socket_connection_token }, id: 1 }.
 *  3. Получаем Centrifugo client id → POST /api/v1/centrifuge/subscribe
 *     { channels: ["$alerts:donation_<id>"], client } → token канала.
 *  4. Подписываемся: { params: { channel, token }, method: 1, id: 2 }.
 *  5. Получаем publication-события донатов на канале.
 */
export class DonationAlertsController extends ProviderController {
  private ws: WebSocket | null = null;

  async connect(): Promise<void> {
    const user = await this.fetchUserInfo();
    const channel = `$alerts:donation_${user.id}`;

    const ws = new WebSocket(CENTRIFUGO_WS_URL);
    this.ws = ws;

    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => {
        ws.terminate();
        reject(new Error("DonationAlerts: таймаут подключения Centrifugo"));
      }, 15_000);

      let settled = false;
      const fail = (err: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        reject(err);
      };

      ws.on("open", () => {
        // Шаг 1: подключаемся к Centrifugo (method 0)
        ws.send(JSON.stringify({ params: { token: user.socketConnectionToken }, id: 1 }));
      });

      ws.on("message", (raw) => {
        try {
          const msg = JSON.parse(raw.toString()) as {
            id?: number;
            result?: { client?: string; channel?: string; data?: { data?: Record<string, unknown> } };
          };

          // Ответ на connect (id=1) → получили client id → подписка через REST
          if (msg.id === 1 && msg.result?.client) {
            void this.subscribeChannel(ws, channel, msg.result.client).catch(fail);
          }
          // Подтверждение подписки (id=2) → подключены
          else if (msg.id === 2) {
            if (!settled) {
              settled = true;
              clearTimeout(timeout);
              resolve();
            }
          }
          // Донат (publication)
          else if (msg.result?.channel === channel && msg.result?.data?.data) {
            this.emitDonation(msg.result.data.data);
          }
        } catch {
          /* невалидный кадр — пропускаем */
        }
      });

      ws.on("error", fail);
      ws.on("close", () => {
        this.connected = false;
        fail(new Error("DonationAlerts: соединение Centrifugo закрыто"));
      });
    });

    // Centrifugo подключён — подтягиваем прошлые донаты (историю) из REST API.
    void this.fetchPastDonations();
  }

  async disconnect(): Promise<void> {
    if (this.ws) {
      this.ws.terminate();
      this.ws = null;
    }
  }

  async sendMessage(_message: string): Promise<void> {
    throw new Error("DonationAlerts не поддерживает отправку сообщений в чат");
  }

  async refreshAccessToken(): Promise<void> {
    if (!this.refreshToken) throw new Error("DonationAlerts: нет refresh token");
    const params = new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: this.refreshToken,
      client_id: this.env.DONATIONALERTS_CLIENT_ID,
      client_secret: this.env.DONATIONALERTS_CLIENT_SECRET,
      scope: DA_SCOPES,
    });
    const res = await fetch("https://www.donationalerts.com/oauth/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: params.toString(),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`DonationAlerts refresh failed (${res.status}): ${body.slice(0, 200)}`);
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

  private async subscribeChannel(
    ws: WebSocket,
    channel: string,
    client: string,
  ): Promise<void> {
    const res = await fetch(`${DA_API}/centrifuge/subscribe`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ channels: [channel], client }),
    });
    if (!res.ok) throw new Error(`DonationAlerts subscribe failed: ${res.status}`);
    const json = (await res.json()) as { channels?: Array<{ channel: string; token: string }> };
    const token = json.channels?.find((c) => c.channel === channel)?.token;
    if (!token) throw new Error("DonationAlerts: нет token канала");
    // Шаг 2: подписываемся на канал (method 1)
    ws.send(JSON.stringify({ params: { channel, token }, method: 1, id: 2 }));
  }

  private async fetchUserInfo(): Promise<{ id: string; socketConnectionToken: string }> {
    const res = await fetch(`${DA_API}/user/oauth`, {
      headers: { Authorization: `Bearer ${this.accessToken}` },
    });
    if (!res.ok) throw new Error(`DonationAlerts user/oauth failed: ${res.status}`);
    const json = (await res.json()) as {
      data?: { id?: number | string; socket_connection_token?: string };
    };
    const d = json.data;
    if (!d?.id || !d?.socket_connection_token) {
      throw new Error("DonationAlerts: нет id/socket_connection_token в ответе user/oauth");
    }
    return { id: String(d.id), socketConnectionToken: d.socket_connection_token };
  }

  private emitDonation(d: Record<string, unknown>, sentAt?: string): void {
    this.emit("donation", {
      provider: this.provider,
      amount: Number(d.amount ?? 0),
      currency: String(d.currency ?? "RUB"),
      username: String(d.username ?? "anonymous"),
      message: typeof d.message === "string" ? d.message : undefined,
      sentAt: sentAt ?? new Date().toISOString(),
    });
  }

  /** Запрашивает прошлые донаты (историю) и эмитит их от старых к новым. */
  private async fetchPastDonations(): Promise<void> {
    try {
      const res = await fetch(`${DA_API}/alerts/donations?page=1`, {
        headers: { Authorization: `Bearer ${this.accessToken}` },
      });
      if (!res.ok) return; // нет прав или пусто — не критично
      const json = (await res.json()) as {
        data?: Array<{
          username?: string;
          message?: string;
          amount?: number | string;
          currency?: string;
          created_at?: string;
        }>;
      };
      const items = json.data ?? [];
      // API отдаёт новые сверху — эмитим от старых к новым
      for (const d of items.slice().reverse()) {
        this.emitDonation(
          {
            amount: d.amount,
            currency: d.currency,
            username: d.username,
            message: d.message,
          },
          this.parseDonationDate(d.created_at),
        );
      }
    } catch {
      /* история не критична — пропускаем */
    }
  }

  /** DonationAlerts отдаёт "YYYY-MM-DD HH:MM:SS" (UTC) → ISO-строка. */
  private parseDonationDate(createdAt: string | undefined): string {
    if (!createdAt) return new Date().toISOString();
    const d = new Date(`${createdAt.replace(" ", "T")}Z`);
    return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
  }
}
