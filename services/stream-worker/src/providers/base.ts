import { EventEmitter } from "node:events";
import type { AccountToken, ModerateAction, Provider, ProviderStatus } from "../lib/contracts.js";
import { decryptSecret } from "../lib/crypto.util.js";
import type { Env } from "../config/env.js";

const DEFAULT_BACKOFF_MS = [2000, 5000, 15000, 30000];

export interface TokensSnapshot {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number | null;
}

export interface SetTokensInput {
  accessToken: string;
  refreshToken?: string | null;
  expiresAt?: number | null;
}

/**
 * Базовый контроллер подключения к одной платформе одного стримера.
 * Каждая платформа каждого стримера — отдельный экземпляр с собственным
 * Circuit Breaker и экспоненциальным backoff. Сбой одного контроллера
 * не влияет на остальные.
 *
 * События: "status", "chat", "donation", "error", "tokens-updated".
 */
export abstract class ProviderController extends EventEmitter {
  readonly userId: string;
  readonly provider: Provider;

  protected accessToken: string;
  protected refreshToken: string | null;
  protected expiresAt: number | null;

  protected connected = false;
  protected stopped = false;
  protected failures = 0;
  protected reconnectTimer: NodeJS.Timeout | null = null;

  constructor(userId: string, account: AccountToken, protected readonly env: Env) {
    super();
    this.userId = userId;
    this.provider = account.provider;
    this.accessToken = decryptSecret(account.encryptedAccessToken);
    this.refreshToken = account.encryptedRefreshToken ? decryptSecret(account.encryptedRefreshToken) : null;
    this.expiresAt = account.expiresAt ? Date.parse(account.expiresAt) : null;
  }

  abstract connect(): Promise<void>;
  abstract disconnect(): Promise<void>;
  abstract sendMessage(message: string): Promise<void>;
  abstract refreshAccessToken(): Promise<void>;

  /**
   * Модерация чата (таймаут/бан/разбан). По умолчанию не поддерживается —
   * провайдеры переопределяют (Twitch — IRC-команды, YouTube — liveChatBans).
   */
  async moderate(
    _action: ModerateAction,
    _targetUserId: string,
    _targetNickname: string,
    _durationSeconds?: number,
  ): Promise<void> {
    throw new Error(`${this.provider}: модерация не поддерживается`);
  }

  get isConnected(): boolean {
    return this.connected;
  }

  async start(): Promise<void> {
    this.stopped = false;
    await this.safeConnect();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    this.clearReconnect();
    try {
      await this.disconnect();
    } catch {
      /* игнорируем */
    }
    this.connected = false;
    this.emitStatus("disconnected");
  }

  protected emitStatus(status: ProviderStatus, message?: string): void {
    this.emit("status", { provider: this.provider, status, message, updatedAt: new Date().toISOString() });
  }

  protected setTokens(t: SetTokensInput): void {
    this.accessToken = t.accessToken;
    if (t.refreshToken !== undefined) this.refreshToken = t.refreshToken;
    if (t.expiresAt !== undefined) this.expiresAt = t.expiresAt;
    this.emit("tokens-updated", this.getTokens());
  }

  getTokens(): TokensSnapshot {
    return { accessToken: this.accessToken, refreshToken: this.refreshToken, expiresAt: this.expiresAt };
  }

  /** При приближении истечения access token — автообновление. */
  protected async ensureFreshToken(): Promise<string> {
    if (this.expiresAt && this.expiresAt - Date.now() < 60_000) {
      await this.refreshAccessToken();
    }
    if (!this.accessToken) throw new Error(`Нет access token для ${this.provider}`);
    return this.accessToken;
  }

  /** Подключение с изоляцией ошибки и экспоненциальным переподключением. */
  protected async safeConnect(): Promise<void> {
    if (this.stopped) return;
    try {
      await this.ensureFreshToken();
      await this.connect();
      this.connected = true;
      this.failures = 0;
      this.emitStatus("connected");
    } catch (err) {
      this.connected = false;
      this.failures += 1;
      this.emitStatus("error", err instanceof Error ? err.message : String(err));
      this.emit("error", err);
      this.scheduleReconnect();
    }
  }

  protected scheduleReconnect(): void {
    if (this.stopped || this.reconnectTimer) return;
    const backoff = this.backoffSequence();
    const delay = backoff[Math.min(this.failures - 1, backoff.length - 1)] ?? backoff[backoff.length - 1];
    this.emitStatus("connecting");
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.safeConnect();
    }, delay);
  }

  protected backoffSequence(): number[] {
    const seq = this.env.RECONNECT_BACKOFF_MS.split(",")
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n > 0);
    return seq.length > 0 ? seq : DEFAULT_BACKOFF_MS;
  }

  protected clearReconnect(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }
}
