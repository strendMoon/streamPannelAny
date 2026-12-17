import { spawn, type ChildProcess } from "node:child_process";
import { createRequire } from "node:module";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { getEnv } from "../../config/env.js";
import { logger } from "../../lib/logger.js";
import { prisma } from "../../lib/prisma.js";
import {
  RESTREAM_PROVIDERS,
  loadRestreamConfig,
  type RestreamProvider,
  type RuntimeRestreamTarget,
} from "./live.config.js";

const require = createRequire(import.meta.url);
// CJS-пакеты без ESM-типов: подключаем через require.
const ffmpegStatic = require("ffmpeg-static") as string | null;
interface NmsSession {
  id?: string;
  streamPath?: string;
  streamName?: string;
  inBytes?: number;
  videoWidth?: number;
  videoHeight?: number;
  videoFramerate?: number;
  videoDatarate?: number;
  socket?: { once?: (event: string, listener: () => void) => void };
}
interface NodeMediaServerInstance {
  run: () => Promise<void> | void;
  stop: () => Promise<void> | void;
  on: (event: string, listener: (session: NmsSession) => void) => void;
}
type NodeMediaServerCtor = new (config: Record<string, unknown>) => NodeMediaServerInstance;

export type TargetStatus = "idle" | "connecting" | "active" | "error" | "disabled" | "no_key";

export interface TargetRuntimePublic {
  status: TargetStatus;
  error: string | null;
  startedAt: number | null;
  restarts: number;
}

export interface RestreamRuntimeSnapshot {
  available: boolean;
  error: string | null;
  ingest: {
    active: boolean;
    bitrateKbps: number;
    fps: number;
    width: number;
    height: number;
    startedAt: number | null;
  };
  targets: Record<RestreamProvider, TargetRuntimePublic>;
}

interface TargetProcess {
  child: ChildProcess;
  stopping: boolean;
  finished: boolean;
  activeTimer: NodeJS.Timeout | null;
  watchdogTimer: NodeJS.Timeout | null;
  stderr: string[];
  lastProgressAt: number;
  lastOutTimeUs: number;
  lastTotalSize: number;
  lastFrame: number;
}

interface UserRuntime {
  userId: string;
  ingestActive: boolean;
  ingestToken: string | null;
  ingestStartedAt: number | null;
  ingestSession: NmsSession | null;
  ingestBitrateKbps: number;
  ingestFps: number;
  ingestWidth: number;
  ingestHeight: number;
  lastBytes: number;
  lastSampleAt: number;
  config: RuntimeRestreamTarget[];
  targets: Map<RestreamProvider, TargetRuntimePublic>;
  procs: Map<RestreamProvider, TargetProcess>;
  timers: Map<RestreamProvider, NodeJS.Timeout>;
  pollTimer: NodeJS.Timeout | null;
}

const RESTART_DELAYS = [2000, 5000, 15000, 30000, 60000];
const NO_DATA_TIMEOUT_MS = 12000;

function joinRtmpUrl(base: string, key: string): string {
  return `${base.replace(/\/+$/, "")}/${key.replace(/^\/+/, "")}`;
}

function extractToken(session: NmsSession): string | null {
  if (session.streamName && session.streamName.length > 0) return session.streamName;
  const p = session.streamPath ?? "";
  const parts = p.split("/").filter(Boolean);
  return parts.length > 0 ? parts[parts.length - 1] : null;
}

/**
 * Локальный рестрим: принимает RTMP-поток от OBS на `127.0.0.1:1935`
 * (node-media-server) и для каждой платформы с заданным ключом запускает
 * отдельный процесс FFmpeg (`-c copy`, без перекодирования).
 *
 * Всё работает на компьютере стримера: ключи платформ шифруются в БД,
 * поток никуда больше не отправляется, кроме выбранных платформ.
 */
class RestreamManager {
  private nms: NodeMediaServerInstance | null = null;
  private ffmpegPath: string | null = null;
  private host = "127.0.0.1";
  private port = 1935;
  private previewPort = 8001;
  private previewAvailable = false;
  private available = false;
  private startError: string | null = null;
  private states = new Map<string, UserRuntime>();
  private started = false;

  get ingestUrlBase(): string {
    return `rtmp://${this.host}:${this.port}/live`;
  }

  get isPreviewAvailable(): boolean {
    return this.previewAvailable;
  }

  /** ID пользователей, чей поток OBS сейчас принимается локальным приёмником. */
  getActiveUserIds(): string[] {
    const ids: string[] = [];
    for (const st of this.states.values()) {
      if (st.ingestActive) ids.push(st.userId);
    }
    return ids;
  }

  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;
    const env = getEnv();
    this.host = env.RTMP_HOST;
    this.port = env.RTMP_PORT;
    this.previewPort = env.PREVIEW_HTTP_PORT;
    this.previewAvailable = false;
    this.available = false;
    this.startError = null;

    // Проверяем наличие ffmpeg (ffmpeg-static кладёт бинарник при npm install)
    this.ffmpegPath = env.FFMPEG_PATH || ffmpegStatic;
    if (!this.ffmpegPath) {
      this.startError = "FFmpeg не найден: переустановите зависимости (npm install в services/api-gateway) или задайте FFMPEG_PATH";
      logger.error(this.startError);
      return;
    }

    const busy = await this.probePort(this.port);
    if (busy) {
      this.startError = busy;
      logger.error({ host: this.host, port: this.port }, `Рестрим недоступен: ${busy}`);
      return;
    }

    // HTTP-FLV для предпросмотра потока OBS в браузере (не критично для рестрима)
    const previewBusy = await this.probePort(this.previewPort);
    const enablePreview = !previewBusy;
    if (previewBusy) {
      logger.warn({ port: this.previewPort }, "Предпросмотр OBS недоступен: HTTP-порт занят");
    }

    try {
      const NodeMediaServer = require("node-media-server") as NodeMediaServerCtor;
      const storePath = path.join(os.tmpdir(), "stream-panel", "nms");
      const nmsConfig: Record<string, unknown> = {
        bind: this.host,
        rtmp: { port: this.port },
        auth: { play: false, publish: false },
        record: { auto: false },
        store: { path: storePath },
        webadmin: { enable: false },
        notify: { url: "" },
      };
      if (enablePreview) nmsConfig.http = { port: this.previewPort };
      const nms = new NodeMediaServer(nmsConfig);
      this.nms = nms;
      nms.on("postPublish", (session) => {
        void this.handlePostPublish(session).catch((err) =>
          logger.error({ err }, "Рестрим: ошибка обработки postPublish"),
        );
      });
      nms.on("donePublish", (session) => {
        void this.handleDonePublish(session).catch((err) =>
          logger.error({ err }, "Рестрим: ошибка обработки donePublish"),
        );
      });
      await nms.run();
      this.available = true;
      this.previewAvailable = enablePreview;
      logger.info(
        { host: this.host, port: this.port, previewPort: enablePreview ? this.previewPort : null },
        "Локальный RTMP-приёмник рестрима запущен",
      );
    } catch (err) {
      this.available = false;
      this.startError = err instanceof Error ? err.message : String(err);
      logger.error({ err }, "Не удалось запустить локальный RTMP-приёмник рестрима");
    }
  }

  async stop(): Promise<void> {
    for (const st of this.states.values()) {
      this.stopIngestRuntime(st);
    }
    this.states.clear();
    try {
      await this.nms?.stop();
    } catch {
      /* ignore */
    }
    this.nms = null;
    this.available = false;
    this.previewAvailable = false;
    this.started = false;
  }

  /** Перечитывает настройки пользователя после сохранения (без перезапуска сервиса). */
  async syncUser(userId: string): Promise<void> {
    const config = await loadRestreamConfig(userId);
    const st = this.states.get(userId);
    if (!st) return;
    st.config = config;

    if (!st.ingestActive) {
      for (const provider of RESTREAM_PROVIDERS) {
        const cfg = config.find((c) => c.provider === provider);
        const rt = this.ensureTarget(st, provider);
        rt.status = !cfg?.enabled ? "disabled" : cfg.streamKey ? "idle" : "no_key";
        rt.error = null;
        rt.startedAt = null;
      }
      return;
    }

    // Поток уже идёт — приводим набор FFmpeg-процессов к новым настройкам.
    for (const provider of RESTREAM_PROVIDERS) {
      const cfg = config.find((c) => c.provider === provider);
      const shouldRun = Boolean(cfg?.enabled && cfg.streamKey && cfg.rtmpUrl);
      const existing = st.procs.get(provider);
      if (shouldRun && cfg) {
        if (!existing) this.startTarget(st, cfg);
      } else {
        if (existing) this.stopTarget(st, provider);
        const rt = this.ensureTarget(st, provider);
        rt.status = !cfg?.enabled ? "disabled" : !cfg?.streamKey ? "no_key" : "idle";
        rt.error = null;
        rt.startedAt = null;
      }
    }
  }

  getRuntime(userId: string): RestreamRuntimeSnapshot {
    const st = this.states.get(userId);
    const targets = {} as Record<RestreamProvider, TargetRuntimePublic>;
    for (const p of RESTREAM_PROVIDERS) {
      const rt = st?.targets.get(p);
      targets[p] = rt
        ? { ...rt }
        : { status: "idle", error: null, startedAt: null, restarts: 0 };
    }
    return {
      available: this.available,
      error: this.startError,
      ingest: {
        active: st?.ingestActive ?? false,
        bitrateKbps: st?.ingestBitrateKbps ?? 0,
        fps: st?.ingestFps ?? 0,
        width: st?.ingestWidth ?? 0,
        height: st?.ingestHeight ?? 0,
        startedAt: st?.ingestStartedAt ?? null,
      },
      targets,
    };
  }

  // ---------------------------------------------------------------- internal

  private probePort(port: number): Promise<string | null> {
    return new Promise((resolve) => {
      const srv = net.createServer();
      srv.once("error", (err: NodeJS.ErrnoException) => {
        if (err.code === "EADDRINUSE") {
          const envName = port === this.port ? "RTMP_PORT" : "PREVIEW_HTTP_PORT";
          resolve(`порт ${port} уже занят другим процессом (измените ${envName} в .env)`);
        } else {
          resolve(err.message);
        }
      });
      srv.once("listening", () => {
        srv.close(() => resolve(null));
      });
      srv.listen(port, this.host);
    });
  }

  private getOrCreateState(userId: string): UserRuntime {
    let st = this.states.get(userId);
    if (!st) {
      st = {
        userId,
        ingestActive: false,
        ingestToken: null,
        ingestStartedAt: null,
        ingestSession: null,
        ingestBitrateKbps: 0,
        ingestFps: 0,
        ingestWidth: 0,
        ingestHeight: 0,
        lastBytes: 0,
        lastSampleAt: 0,
        config: [],
        targets: new Map(),
        procs: new Map(),
        timers: new Map(),
        pollTimer: null,
      };
      for (const p of RESTREAM_PROVIDERS) {
        st.targets.set(p, { status: "idle", error: null, startedAt: null, restarts: 0 });
      }
      this.states.set(userId, st);
    }
    return st;
  }

  private ensureTarget(st: UserRuntime, provider: RestreamProvider): TargetRuntimePublic {
    let rt = st.targets.get(provider);
    if (!rt) {
      rt = { status: "idle", error: null, startedAt: null, restarts: 0 };
      st.targets.set(provider, rt);
    }
    return rt;
  }

  private async handlePostPublish(session: NmsSession): Promise<void> {
    const token = extractToken(session);
    if (!token) return;
    const user = await prisma.user.findUnique({
      where: { obsWidgetToken: token },
      select: { id: true },
    });
    if (!user) {
      logger.warn({ streamPath: session.streamPath }, "Рестрим: поток с неизвестным токеном — игнорируем");
      return;
    }

    const st = this.getOrCreateState(user.id);
    if (st.ingestActive && st.ingestToken === token) return;

    const config = await loadRestreamConfig(user.id);
    st.config = config;
    st.ingestActive = true;
    st.ingestToken = token;
    st.ingestStartedAt = Date.now();
    st.ingestSession = session;
    st.ingestBitrateKbps = 0;
    st.ingestFps = Number(session.videoFramerate ?? 0);
    st.ingestWidth = Number(session.videoWidth ?? 0);
    st.ingestHeight = Number(session.videoHeight ?? 0);
    st.lastBytes = Number(session.inBytes ?? 0);
    st.lastSampleAt = Date.now();

    // NodeMediaServer держит публикацию ещё 30 секунд (grace для переподключения),
    // поэтому факт остановки OBS ловим сразу по закрытию сокета публикатора.
    session.socket?.once?.("close", () => {
      if (st.ingestSession === session) {
        this.stopIngestRuntime(st);
        logger.info({ userId: user.id }, "Рестрим: поток OBS завершён (соединение закрыто)");
      }
    });

    for (const provider of RESTREAM_PROVIDERS) {
      const cfg = config.find((c) => c.provider === provider);
      const rt = this.ensureTarget(st, provider);
      rt.error = null;
      rt.startedAt = null;
      rt.restarts = 0;
      if (cfg?.enabled && cfg.streamKey) {
        this.startTarget(st, cfg);
      } else {
        rt.status = !cfg?.enabled ? "disabled" : "no_key";
      }
    }

    this.startBitratePoll(st);
    logger.info(
      { userId: user.id, targets: config.filter((c) => c.enabled && c.streamKey).map((c) => c.provider) },
      "Рестрим: получен поток от OBS",
    );
  }

  private async handleDonePublish(session: NmsSession): Promise<void> {
    const token = extractToken(session);
    if (!token) return;
    const user = await prisma.user.findUnique({
      where: { obsWidgetToken: token },
      select: { id: true },
    });
    if (!user) return;
    const st = this.states.get(user.id);
    if (st && st.ingestToken === token) {
      this.stopIngestRuntime(st);
      logger.info({ userId: user.id }, "Рестрим: поток OBS завершён");
    }
  }

  private startTarget(st: UserRuntime, cfg: RuntimeRestreamTarget): void {
    if (!cfg.streamKey || !cfg.rtmpUrl || !st.ingestToken) return;
    const provider = cfg.provider;
    const existing = st.procs.get(provider);
    if (existing) return;
    const rt = this.ensureTarget(st, provider);

    if (!this.ffmpegPath) {
      rt.status = "error";
      rt.error = "FFmpeg не найден";
      return;
    }

    const pendingTimer = st.timers.get(provider);
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      st.timers.delete(provider);
    }

    const ingestUrl = `${this.ingestUrlBase}/${st.ingestToken}`;
    const dest = joinRtmpUrl(cfg.rtmpUrl, cfg.streamKey);
    const secret = cfg.streamKey;
    const redact = (line: string) => (secret ? line.split(secret).join("***") : line);
    const args = [
      "-hide_banner",
      "-loglevel",
      "warning",
      "-nostdin",
      "-progress",
      "pipe:1",
      "-nostats",
      "-i",
      ingestUrl,
      "-c",
      "copy",
      "-f",
      "flv",
      "-flvflags",
      "no_duration_filesize",
      dest,
    ];

    let child: ChildProcess;
    try {
      child = spawn(this.ffmpegPath, args, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    } catch (err) {
      rt.status = "error";
      rt.error = err instanceof Error ? err.message : String(err);
      this.scheduleRestart(st, cfg);
      return;
    }

    const rec: TargetProcess = {
      child,
      stopping: false,
      finished: false,
      activeTimer: null,
      watchdogTimer: null,
      stderr: [],
      lastProgressAt: Date.now(),
      lastOutTimeUs: -1,
      lastTotalSize: 0,
      lastFrame: 0,
    };
    st.procs.set(provider, rec);
    rt.status = "connecting";
    rt.error = null;
    rt.startedAt = Date.now();

    child.stderr?.on("data", (chunk: Buffer | string) => {
      const lines = chunk
        .toString()
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      for (const line of lines) {
        rec.stderr.push(redact(line));
        if (rec.stderr.length > 20) rec.stderr.shift();
      }
    });

    // FFmpeg -progress pipe:1 печатает блоки key=value: по ним понимаем, что
    // поток реально уходит на платформу, а не завис в отправке.
    child.stdout?.on("data", (chunk: Buffer | string) => {
      if (rec.finished || rec.stopping) return;
      const lines = chunk.toString().split(/\r?\n/);
      let progressed = false;
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || !line.includes("=")) continue;
        const eq = line.indexOf("=");
        const key = line.slice(0, eq);
        const val = line.slice(eq + 1).trim();
        if (key === "out_time_us") {
          const n = Number(val);
          if (Number.isFinite(n) && n > rec.lastOutTimeUs) {
            rec.lastOutTimeUs = n;
            progressed = true;
          }
        } else if (key === "total_size") {
          const n = Number(val);
          if (Number.isFinite(n) && n > rec.lastTotalSize) {
            rec.lastTotalSize = n;
            progressed = true;
          }
        } else if (key === "frame") {
          const n = Number(val);
          if (Number.isFinite(n) && n > rec.lastFrame) {
            rec.lastFrame = n;
            progressed = true;
          }
        }
      }
      if (progressed) {
        rec.lastProgressAt = Date.now();
        // Первые реальные байты/время на выходе — платформа принимает поток.
        if (rt.status === "connecting" && (rec.lastOutTimeUs > 0 || rec.lastTotalSize > 0 || rec.lastFrame >= 2)) {
          rt.status = "active";
          rt.startedAt = Date.now();
        }
      }
    });

    // Watchdog: если FFmpeg подключился, но данные на платформу не уходят
    // (сервер не читает / ключ отклонён) — не показываем ложный «Активный»,
    // перезапускаем соединение.
    rec.watchdogTimer = setInterval(() => {
      if (rec.finished || rec.stopping || st.procs.get(provider) !== rec) return;
      if (Date.now() - rec.lastProgressAt > NO_DATA_TIMEOUT_MS) {
        rt.status = "error";
        rt.error = "Платформа не принимает поток (нет передачи данных)";
        rec.stderr.push(rt.error);
        if (rec.watchdogTimer) {
          clearInterval(rec.watchdogTimer);
          rec.watchdogTimer = null;
        }
        try {
          child.kill("SIGKILL");
        } catch {
          /* ignore */
        }
        if (st.procs.get(provider) === rec) st.procs.delete(provider);
        // Обрабатываем ошибку сразу (exit-событие позже проигнорируется по finished)
        this.handleTargetExit(st, provider, rec, 1, null);
      }
    }, 2000);
    rec.watchdogTimer.unref?.();

    child.on("error", (err) => {
      rec.stderr.push(redact(err.message));
      this.handleTargetExit(st, provider, rec, null, null);
    });
    child.on("exit", (code, signal) => {
      this.handleTargetExit(st, provider, rec, code, signal);
    });

    logger.info({ userId: st.userId, provider, dest: `${cfg.rtmpUrl}/***` }, "Рестрим: запущен FFmpeg");
  }

  private handleTargetExit(
    st: UserRuntime,
    provider: RestreamProvider,
    rec: TargetProcess,
    code: number | null,
    signal: NodeJS.Signals | null,
  ): void {
    if (rec.finished) return;
    rec.finished = true;
    if (rec.activeTimer) {
      clearTimeout(rec.activeTimer);
      rec.activeTimer = null;
    }
    if (rec.watchdogTimer) {
      clearInterval(rec.watchdogTimer);
      rec.watchdogTimer = null;
    }
    if (st.procs.get(provider) === rec) st.procs.delete(provider);
    if (rec.stopping || !st.ingestActive) return;

    // Код 0 у FFmpeg при живом ingest означает, что источник (OBS) закрылся.
    if (code === 0) {
      this.stopIngestRuntime(st);
      logger.info({ userId: st.userId }, "Рестрим: поток OBS завершён (FFmpeg завершился)");
      return;
    }

    const rt = this.ensureTarget(st, provider);
    const cfgErr = st.config.find((c) => c.provider === provider);
    const lastRaw = rec.stderr[rec.stderr.length - 1] ?? "";
    const lastErr = cfgErr?.streamKey ? lastRaw.split(cfgErr.streamKey).join("***") : lastRaw;
    rt.status = "error";
    rt.error = lastErr || `FFmpeg завершился (код ${code ?? "?"}${signal ? `, ${signal}` : ""})`;
    rt.restarts += 1;
    logger.warn({ userId: st.userId, provider, code, signal, error: rt.error }, "Рестрим: ошибка платформы");

    const cfg = st.config.find((c) => c.provider === provider);
    if (cfg?.enabled && cfg.streamKey && cfg.rtmpUrl) {
      this.scheduleRestart(st, cfg);
    }
  }

  private scheduleRestart(st: UserRuntime, cfg: RuntimeRestreamTarget): void {
    const provider = cfg.provider;
    const existing = st.timers.get(provider);
    if (existing) clearTimeout(existing);
    const rt = this.ensureTarget(st, provider);
    const delay = RESTART_DELAYS[Math.min(Math.max(rt.restarts - 1, 0), RESTART_DELAYS.length - 1)];
    const timer = setTimeout(() => {
      st.timers.delete(provider);
      if (!st.ingestActive || !st.ingestToken) return;
      const current = st.config.find((c) => c.provider === provider);
      if (!current?.enabled || !current.streamKey || !current.rtmpUrl) return;
      this.startTarget(st, current);
    }, delay);
    timer.unref?.();
    st.timers.set(provider, timer);
  }

  private stopTarget(st: UserRuntime, provider: RestreamProvider): void {
    const rec = st.procs.get(provider);
    const timer = st.timers.get(provider);
    if (timer) {
      clearTimeout(timer);
      st.timers.delete(provider);
    }
    if (rec) {
      rec.stopping = true;
      if (rec.activeTimer) {
        clearTimeout(rec.activeTimer);
        rec.activeTimer = null;
      }
      if (rec.watchdogTimer) {
        clearInterval(rec.watchdogTimer);
        rec.watchdogTimer = null;
      }
      st.procs.delete(provider);
      try {
        rec.child.kill();
      } catch {
        /* ignore */
      }
      const child = rec.child;
      const killTimer = setTimeout(() => {
        if (!rec.finished) {
          try {
            child.kill("SIGKILL");
          } catch {
            /* ignore */
          }
        }
      }, 3000);
      killTimer.unref?.();
    }
  }

  private startBitratePoll(st: UserRuntime): void {
    if (st.pollTimer) clearInterval(st.pollTimer);
    st.pollTimer = setInterval(() => {
      if (!st.ingestActive || !st.ingestSession) return;
      const session = st.ingestSession;
      const now = Date.now();
      const bytes = Number(session.inBytes ?? 0);
      const elapsedSec = (now - st.lastSampleAt) / 1000;
      if (elapsedSec > 0) {
        const kbps = Math.round(((bytes - st.lastBytes) * 8) / 1000 / elapsedSec);
        st.ingestBitrateKbps = Math.max(0, kbps);
        st.lastBytes = bytes;
        st.lastSampleAt = now;
      }
      st.ingestFps = Number(session.videoFramerate ?? st.ingestFps ?? 0);
      st.ingestWidth = Number(session.videoWidth ?? st.ingestWidth ?? 0);
      st.ingestHeight = Number(session.videoHeight ?? st.ingestHeight ?? 0);
    }, 2000);
    st.pollTimer.unref?.();
  }

  private stopIngestRuntime(st: UserRuntime): void {
    if (st.pollTimer) {
      clearInterval(st.pollTimer);
      st.pollTimer = null;
    }
    for (const timer of st.timers.values()) clearTimeout(timer);
    st.timers.clear();
    for (const provider of RESTREAM_PROVIDERS) {
      const rec = st.procs.get(provider);
      if (rec) {
        rec.stopping = true;
        if (rec.activeTimer) {
          clearTimeout(rec.activeTimer);
          rec.activeTimer = null;
        }
        if (rec.watchdogTimer) {
          clearInterval(rec.watchdogTimer);
          rec.watchdogTimer = null;
        }
        try {
          rec.child.kill();
        } catch {
          /* ignore */
        }
        const child = rec.child;
        const killTimer = setTimeout(() => {
          if (!rec.finished) {
            try {
              child.kill("SIGKILL");
            } catch {
              /* ignore */
            }
          }
        }, 3000);
        killTimer.unref?.();
      }
    }
    st.procs.clear();
    st.ingestActive = false;
    st.ingestToken = null;
    st.ingestStartedAt = null;
    st.ingestSession = null;
    st.ingestBitrateKbps = 0;
    st.ingestFps = 0;
    st.ingestWidth = 0;
    st.ingestHeight = 0;
    for (const provider of RESTREAM_PROVIDERS) {
      const cfg = st.config.find((c) => c.provider === provider);
      const rt = this.ensureTarget(st, provider);
      rt.status = !cfg?.enabled ? "disabled" : !cfg?.streamKey ? "no_key" : "idle";
      rt.error = null;
      rt.startedAt = null;
      rt.restarts = 0;
    }
  }
}

export const restreamManager = new RestreamManager();
