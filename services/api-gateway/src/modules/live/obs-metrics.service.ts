import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import WebSocket from "ws";
import { getEnv } from "../../config/env.js";
import { logger } from "../../lib/logger.js";
import { notifyUser } from "../notifications/notifications.service.js";
import { restreamManager } from "./restream.manager.js";

export interface ObsMetricsSnapshot {
  connected: boolean;
  outputActive: boolean;
  cpuUsage: number | null;
  bitrateKbps: number | null;
  fps: number | null;
  durationSec: number | null;
  updatedAt: string | null;
  error: string | null;
}

interface ObsWsConfig {
  server_enabled?: boolean;
  auth_required?: boolean;
  server_port?: number;
  server_password?: string;
}

const DEFAULT_PORT = 4455;
const POLL_INTERVAL_MS = 2000;
const RECONNECT_DELAY_MS = 4000;

function defaultObsConfigPath(): string {
  if (process.platform === "darwin") {
    return path.join(
      os.homedir(),
      "Library",
      "Application Support",
      "obs-studio",
      "plugin_config",
      "obs-websocket",
      "config.json",
    );
  }
  if (process.platform === "win32") {
    const appData = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
    return path.join(appData, "obs-studio", "plugin_config", "obs-websocket", "config.json");
  }
  return path.join(os.homedir(), ".config", "obs-studio", "plugin_config", "obs-websocket", "config.json");
}

function readObsConfig(): ObsWsConfig | null {
  const env = getEnv();
  const configPath = env.OBS_WS_CONFIG || defaultObsConfigPath();
  try {
    const parsed = JSON.parse(readFileSync(configPath, "utf8")) as ObsWsConfig;
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function computeAuth(password: string, salt: string, challenge: string): string {
  const secret = createHash("sha256").update(password + salt).digest("base64");
  return createHash("sha256").update(secret + challenge).digest("base64");
}

/**
 * Клиент OBS WebSocket (protocol v5) для получения метрик OBS:
 * нагрузка CPU (GetStats) и фактический битрейт стрима (GetStreamStatus.outputBytes).
 * Параметры подключения (порт/пароль) автоматически берутся из конфигурации OBS,
 * если они не заданы через OBS_WS_URL / OBS_WS_PASSWORD.
 */
class ObsMetricsService {
  private ws: WebSocket | null = null;
  private stopped = true;
  private pollTimer: NodeJS.Timeout | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private reqSeq = 0;
  private prevBytes: number | null = null;
  private prevBytesAt: number | null = null;
  private lastLoggedError: string | null = null;
  private cpuHighStreak = 0;
  private netIssueStreak = 0;
  private lastCpuAlertAt = 0;
  private lastNetAlertAt = 0;
  private prevSkippedFrames: number | null = null;
  private bitrateBaseline: number | null = null;
  private metrics: ObsMetricsSnapshot = {
    connected: false,
    outputActive: false,
    cpuUsage: null,
    bitrateKbps: null,
    fps: null,
    durationSec: null,
    updatedAt: null,
    error: "OBS WebSocket не подключён",
  };

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    this.clearTimers();
    if (this.ws) {
      try {
        this.ws.removeAllListeners();
        this.ws.terminate();
      } catch {
        /* ignore */
      }
      this.ws = null;
    }
    this.metrics = {
      connected: false,
      outputActive: false,
      cpuUsage: null,
      bitrateKbps: null,
      fps: null,
      durationSec: null,
      updatedAt: this.metrics.updatedAt,
      error: "OBS WebSocket не подключён",
    };
  }

  getMetrics(): ObsMetricsSnapshot {
    return { ...this.metrics };
  }

  private resolveConnection(): { url: string; password: string; enabled: boolean } {
    const env = getEnv();
    const cfg = readObsConfig();
    const port = cfg?.server_port && Number.isFinite(cfg.server_port) ? cfg.server_port : DEFAULT_PORT;
    const url = env.OBS_WS_URL.trim() || `ws://127.0.0.1:${port}`;
    const password = env.OBS_WS_PASSWORD || cfg?.server_password || "";
    // Если адрес не переопределён вручную, а в конфиге OBS сервер выключен — не спамим попытками.
    const enabled = env.OBS_WS_URL.trim().length > 0 || !cfg || cfg.server_enabled !== false;
    return { url, password, enabled };
  }

  private scheduleReconnect(error?: string): void {
    if (error && error !== this.lastLoggedError) {
      this.lastLoggedError = error;
      logger.warn({ error }, "OBS WebSocket: нет подключения");
    }
    if (this.stopped || this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, RECONNECT_DELAY_MS);
    this.reconnectTimer.unref?.();
  }

  private clearPoll(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private clearTimers(): void {
    this.clearPoll();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private disconnectSocket(): void {
    this.clearPoll();
    this.prevBytes = null;
    this.prevBytesAt = null;
    this.cpuHighStreak = 0;
    this.netIssueStreak = 0;
    this.prevSkippedFrames = null;
    this.bitrateBaseline = null;
    if (this.ws) {
      try {
        this.ws.removeAllListeners();
        this.ws.terminate();
      } catch {
        /* ignore */
      }
      this.ws = null;
    }
    this.metrics.connected = false;
    this.metrics.outputActive = false;
    this.metrics.cpuUsage = null;
    this.metrics.bitrateKbps = null;
    this.metrics.fps = null;
    this.metrics.durationSec = null;
  }

  private connect(): void {
    if (this.stopped || this.ws) return;
    const { url, password, enabled } = this.resolveConnection();
    if (!enabled) {
      this.disconnectSocket();
      this.metrics.error = "Сервер WebSocket в OBS выключен";
      this.scheduleReconnect(this.metrics.error);
      return;
    }

    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch (err) {
      this.metrics.error = err instanceof Error ? err.message : String(err);
      this.scheduleReconnect(this.metrics.error);
      return;
    }
    this.ws = ws;

    ws.on("message", (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { op?: number; d?: Record<string, unknown> };
        this.handleMessage(ws, msg);
      } catch {
        /* некорректный кадр */
      }
    });

    ws.on("error", (err) => {
      if (this.ws !== ws) return;
      const code = (err as NodeJS.ErrnoException).code;
      this.metrics.error =
        code === "ECONNREFUSED"
          ? "OBS WebSocket не запущен (включите сервер в OBS: Сервис → Настройки сервера WebSocket)"
          : err.message || "Ошибка OBS WebSocket";
    });

    ws.on("close", (code) => {
      if (this.ws !== ws) return;
      this.disconnectSocket();
      const hint =
        code === 4009
          ? "Неверный пароль OBS WebSocket"
          : this.metrics.error ||
            "OBS WebSocket отключён (включите сервер в OBS: Сервис → Настройки сервера WebSocket)";
      this.metrics.error = hint;
      this.scheduleReconnect(hint);
    });

    ws.on("open", () => {
      if (!password) {
        // без пароля OBS всё равно пришлёт Hello; Identify отправим после него
      }
    });
  }

  private handleMessage(ws: WebSocket, msg: { op?: number; d?: Record<string, unknown> }): void {
    if (!msg.d) return;
    if (msg.op === 0) {
      // Hello
      const auth = msg.d.authentication as { challenge?: string; salt?: string } | undefined;
      const { password } = this.resolveConnection();
      const identify: Record<string, unknown> = { rpcVersion: 1, eventSubscriptions: 0 };
      if (auth?.challenge && auth?.salt) {
        identify.authentication = computeAuth(password, auth.salt, auth.challenge);
      }
      try {
        ws.send(JSON.stringify({ op: 1, d: identify }));
      } catch {
        /* ignore */
      }
      return;
    }
    if (msg.op === 2) {
      // Identified
      this.metrics.connected = true;
      this.metrics.error = null;
      this.lastLoggedError = null;
      logger.info("OBS WebSocket подключён — метрики OBS доступны");
      this.clearPoll();
      this.sendRequests();
      this.pollTimer = setInterval(() => this.sendRequests(), POLL_INTERVAL_MS);
      this.pollTimer.unref?.();
      return;
    }
    if (msg.op === 7) {
      const reqType = String(msg.d.requestType ?? "");
      const status = msg.d.requestStatus as { result?: boolean; comment?: string } | undefined;
      if (status && status.result === false) return;
      const data = (msg.d.responseData ?? {}) as Record<string, unknown>;
      if (reqType === "GetStats") {
        const cpu = Number(data.cpuUsage);
        const fps = Number(data.activeFps);
        if (Number.isFinite(fps)) this.metrics.fps = Math.round(fps * 10) / 10;
        if (Number.isFinite(cpu)) {
          this.metrics.cpuUsage = Math.round(cpu * 10) / 10;
          const env = getEnv();
          if (this.metrics.outputActive && cpu >= env.OBS_CPU_WARN_PERCENT) {
            this.cpuHighStreak += 1;
          } else {
            this.cpuHighStreak = 0;
          }
          if (this.cpuHighStreak >= 3) {
            this.cpuHighStreak = 0;
            void this.sendCpuAlert(cpu);
          }
        }
        this.metrics.updatedAt = new Date().toISOString();
      } else if (reqType === "GetStreamStatus") {
        const active = data.outputActive === true;
        this.metrics.outputActive = active;
        const skipped = Number(data.outputSkippedFrames);
        const congestion = Number(data.outputCongestion ?? 0);
        const reconnecting = data.outputReconnecting === true;

        if (active) {
          const durationMs = Number(data.outputDuration);
          const timecode = typeof data.outputTimecode === "string" ? data.outputTimecode : "";
          if (Number.isFinite(durationMs)) {
            this.metrics.durationSec = Math.max(0, Math.round(durationMs / 1000));
          } else if (timecode) {
            const parts = timecode.split(":").map(Number);
            if (parts.length >= 2 && parts.every((n) => Number.isFinite(n))) {
              const secs =
                parts.length === 3
                  ? parts[0] * 3600 + parts[1] * 60 + parts[2]
                  : parts[0] * 60 + parts[1];
              this.metrics.durationSec = Math.max(0, Math.round(secs));
            }
          }
          const bytes = Number(data.outputBytes);
          const now = Date.now();
          let bitrate: number | null = null;
          if (Number.isFinite(bytes)) {
            if (this.prevBytes !== null && this.prevBytesAt !== null) {
              const dt = (now - this.prevBytesAt) / 1000;
              if (dt > 0.2) {
                const delta = bytes - this.prevBytes;
                bitrate = Math.max(0, Math.round((delta * 8) / 1000 / dt));
                this.metrics.bitrateKbps = bitrate;
              }
            }
            this.prevBytes = bytes;
            this.prevBytesAt = now;
          }

          // Признаки проблем с интернетом/каналом:
          // переподключение OBS, перегрузка выхода, рост пропущенных кадров
          // или резкое падение фактического битрейта относительно базового.
          let issue = reconnecting || (Number.isFinite(congestion) && congestion > 0.05);
          if (Number.isFinite(skipped)) {
            if (this.prevSkippedFrames !== null && skipped > this.prevSkippedFrames) issue = true;
            this.prevSkippedFrames = skipped;
          }
          if (bitrate !== null) {
            if (this.bitrateBaseline === null) {
              this.bitrateBaseline = bitrate;
            } else if (this.bitrateBaseline > 500 && bitrate < this.bitrateBaseline * 0.6) {
              issue = true;
            } else {
              this.bitrateBaseline = this.bitrateBaseline * 0.9 + bitrate * 0.1;
            }
          }
          this.netIssueStreak = issue ? this.netIssueStreak + 1 : Math.max(0, this.netIssueStreak - 1);
          if (this.netIssueStreak >= 2) {
            this.netIssueStreak = 0;
            void this.sendNetworkAlert();
          }
        } else {
          this.prevBytes = null;
          this.prevBytesAt = null;
          this.metrics.bitrateKbps = null;
          this.metrics.durationSec = null;
          this.netIssueStreak = 0;
          this.prevSkippedFrames = null;
          this.bitrateBaseline = null;
        }
        this.metrics.updatedAt = new Date().toISOString();
      }
    }
  }

  private async sendCpuAlert(cpuUsage: number): Promise<void> {
    const env = getEnv();
    const now = Date.now();
    if (now - this.lastCpuAlertAt < env.OBS_ALERT_COOLDOWN_SEC * 1000) return;
    const userIds = restreamManager.getActiveUserIds();
    if (userIds.length === 0) return;
    this.lastCpuAlertAt = now;
    const title = "Высокая нагрузка на процессор";
    const message =
      `Нагрузка ЦП в OBS: ${cpuUsage.toFixed(1)}%. Не хватает мощности процессора — ` +
      "рекомендуем снизить битрейт или отключить часть платформ рестрима (уменьшить количество стриминговых потоков).";
    for (const userId of userIds) {
      try {
        await notifyUser(userId, { type: "obs_cpu", level: "warning", title, message });
      } catch (err) {
        logger.error({ err, userId }, "Не удалось отправить уведомление о нагрузке CPU");
      }
    }
  }

  private async sendNetworkAlert(): Promise<void> {
    const env = getEnv();
    const now = Date.now();
    if (now - this.lastNetAlertAt < env.OBS_ALERT_COOLDOWN_SEC * 1000) return;
    const userIds = restreamManager.getActiveUserIds();
    if (userIds.length === 0) return;
    this.lastNetAlertAt = now;
    const title = "Нестабильное интернет-соединение";
    const message =
      "Обнаружены просадки исходящего потока из OBS (пропущенные кадры или перегрузка канала). " +
      "Рекомендуем снизить битрейт или, если есть возможность, увеличить скорость интернета.";
    for (const userId of userIds) {
      try {
        await notifyUser(userId, { type: "obs_network", level: "warning", title, message });
      } catch (err) {
        logger.error({ err, userId }, "Не удалось отправить уведомление о нестабильном интернете");
      }
    }
  }

  private sendRequests(): void {
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    try {
      const id1 = `stats-${++this.reqSeq}`;
      ws.send(JSON.stringify({ op: 6, d: { requestType: "GetStats", requestId: id1 } }));
      const id2 = `stream-${++this.reqSeq}`;
      ws.send(JSON.stringify({ op: 6, d: { requestType: "GetStreamStatus", requestId: id2 } }));
    } catch {
      /* сокет закроется и переподключится */
    }
  }
}

export const obsMetrics = new ObsMetricsService();
