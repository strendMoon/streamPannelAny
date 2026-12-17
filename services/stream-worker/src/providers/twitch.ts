import WebSocket from "ws";
import { ProviderController } from "./base.js";
import { refreshOAuthToken } from "../lib/oauth.js";
import type { ModerateAction } from "../lib/contracts.js";

const IRC_WS_URL = "wss://irc-ws.chat.twitch.tv:443";

/**
 * Twitch — чат через IRC-over-WebSocket (TMI).
 * Стример читает и пишет в чат своего канала.
 */
export class TwitchController extends ProviderController {
  private ws: WebSocket | null = null;
  private login: string | null = null;

  async connect(): Promise<void> {
    const token = this.accessToken;
    this.login = await this.fetchLogin();
    const channel = `#${this.login}`;

    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(IRC_WS_URL);
      this.ws = ws;
      const timeout = setTimeout(() => {
        ws.terminate();
        reject(new Error("Twitch: таймаут подключения"));
      }, 10_000);

      ws.on("open", () => {
        ws.send(`PASS oauth:${token}`);
        ws.send(`NICK ${this.login!.toLowerCase()}`);
        ws.send("CAP REQ :twitch.tv/tags twitch.tv/commands");
        ws.send(`JOIN ${channel}`);
      });

      ws.on("message", (data) => {
        for (const line of data.toString().split("\r\n")) {
          if (!line) continue;
          if (line.startsWith("PING")) {
            ws.send("PONG :tmi.twitch.tv");
            continue;
          }
          if (line.includes(" 001 ")) {
            clearTimeout(timeout);
            resolve();
            continue;
          }
          if (line.includes("PRIVMSG")) this.parsePrivmsg(line);
        }
      });

      ws.on("error", (err) => {
        clearTimeout(timeout);
        reject(err);
      });
      ws.on("close", () => {
        this.connected = false;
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
    if (!this.ws || !this.connected) throw new Error("Twitch: нет активного соединения");
    this.ws.send(`PRIVMSG #${this.login} :${message}`);
  }

  override async moderate(
    action: ModerateAction,
    targetUserId: string,
    targetNickname: string,
    durationSeconds?: number,
  ): Promise<void> {
    if (!this.ws || !this.connected) throw new Error("Twitch: нет активного соединения");
    const nick = targetNickname || targetUserId;
    let cmd: string;
    if (action === "timeout") cmd = `/timeout ${nick} ${durationSeconds ?? 600}`;
    else if (action === "ban") cmd = `/ban ${nick}`;
    else cmd = `/unban ${nick}`;
    this.ws.send(`PRIVMSG #${this.login} :${cmd}`);
  }

  async refreshAccessToken(): Promise<void> {
    if (!this.refreshToken) throw new Error("Twitch: нет refresh token");
    const t = await refreshOAuthToken({
      tokenUrl: "https://id.twitch.tv/oauth2/token",
      clientId: this.env.TWITCH_CLIENT_ID,
      clientSecret: this.env.TWITCH_CLIENT_SECRET,
      refreshToken: this.refreshToken,
    });
    this.setTokens(t);
  }

  private async fetchLogin(): Promise<string> {
    const res = await fetch("https://api.twitch.tv/helix/users", {
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        "Client-Id": this.env.TWITCH_CLIENT_ID,
      },
    });
    if (!res.ok) throw new Error(`Twitch /users failed: ${res.status}`);
    const json = (await res.json()) as { data?: Array<{ login: string }> };
    const login = json.data?.[0]?.login;
    if (!login) throw new Error("Twitch: не удалось определить логин канала");
    return login;
  }

  private parsePrivmsg(line: string): void {
    // @tags :nick!nick@nick.tmi.twitch.tv PRIVMSG #channel :message
    const idx = line.indexOf("PRIVMSG");
    const meta = line.slice(0, idx);
    const rest = line.slice(idx + "PRIVMSG".length).trim();
    const [channelRaw, ...msgParts] = rest.split(":");
    const channel = channelRaw.trim().replace("#", "");
    const text = msgParts.join(":").trim();
    const nick = /:(\w+)!/.exec(meta)?.[1] ?? "unknown";

    this.emit("chat", {
      provider: this.provider,
      channelId: channel,
      author: { id: nick, nickname: nick },
      text,
      sentAt: new Date().toISOString(),
    });
  }
}
