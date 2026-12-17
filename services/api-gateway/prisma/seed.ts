import { PrismaClient, Prisma } from "@prisma/client";
import argon2, { type Options } from "argon2";
import { randomBytes } from "node:crypto";
import dotenv from "dotenv";

// Seed самодостаточен (не импортирует src/ — работает в Docker без исходников).
dotenv.config();

const DEFAULT_LAYOUT_CONFIG = {
  unified_chat: { x: 0, y: 0, w: 6, h: 9, visible: true },
  donation_feed: { x: 6, y: 0, w: 6, h: 7, visible: true },
  control_panel: { x: 6, y: 7, w: 6, h: 2, visible: true },
  chat_vk_live: { x: 0, y: 9, w: 4, h: 6, visible: true },
  chat_youtube: { x: 4, y: 9, w: 4, h: 6, visible: true },
  chat_twitch: { x: 8, y: 9, w: 4, h: 6, visible: true },
} as const;

const prisma = new PrismaClient();

const HASH_OPTIONS: Options = {
  type: argon2.argon2id,
  memoryCost: 2 ** 16,
  timeCost: 3,
  parallelism: 1,
};

async function main(): Promise<void> {
  const adminPassword = process.env.SEED_ADMIN_PASSWORD ?? "Admin";
  const streamerPassword = process.env.SEED_STREAMER_PASSWORD ?? "Streamer";

  // ---- Тестовый Администратор ----
  await prisma.user.upsert({
    where: { login: "Admin" },
    update: {
      nickname: "Администратор",
      role: "SUPERADMIN",
      status: "ACTIVE",
      forcePasswordChange: true,
    },
    create: {
      login: "Admin",
      nickname: "Администратор",
      passwordHash: await argon2.hash(adminPassword, HASH_OPTIONS),
      role: "SUPERADMIN",
      status: "ACTIVE",
      forcePasswordChange: true,
      obsWidgetToken: randomBytes(32).toString("base64url"),
      layoutConfig: DEFAULT_LAYOUT_CONFIG,
    },
  });

  // ---- Тестовый Стример ----
  const streamer = await prisma.user.upsert({
    where: { login: "Streamer" },
    update: {
      nickname: "Стример",
      role: "USER",
      status: "ACTIVE",
      forcePasswordChange: false,
    },
    create: {
      login: "Streamer",
      nickname: "Стример",
      passwordHash: await argon2.hash(streamerPassword, HASH_OPTIONS),
      role: "USER",
      status: "ACTIVE",
      forcePasswordChange: false,
      obsWidgetToken: randomBytes(32).toString("base64url"),
      layoutConfig: DEFAULT_LAYOUT_CONFIG,
    },
  });

  // ---- Дефолтные настройки чата (upsert по уникальному userId) ----
  await prisma.chatSettings.upsert({
    where: { userId: streamer.id },
    update: {},
    create: {
      userId: streamer.id,
      providers: {
        vk_live: { enabled: false },
        youtube: { enabled: false },
        twitch: { enabled: false },
        donationalerts: { enabled: false },
      },
      moderation: {
        blockLinks: true,
        bannedWords: [],
        minMessageLength: 1,
        maxMessageLength: 500,
      },
      appearance: {
        theme: "dark",
        fontSize: 16,
        fontFamily: "Inter, sans-serif",
        opacity: 1,
      },
    },
  });

  // ---- Дефолтное окно оверлея (детерминированный id) ----
  await prisma.overlayWindow.upsert({
    where: { id: "seed-overlay-main" },
    update: {},
    create: {
      id: "seed-overlay-main",
      userId: streamer.id,
      name: "Главный оверлей",
      layout: {
        width: 1280,
        height: 720,
        widgetIds: ["seed-widget-chat", "seed-widget-alerts", "seed-widget-donation-goal"],
      },
      enabled: true,
    },
  });

  // ---- Дефолтные виджеты (детерминированные id) ----
  const widgets: Array<{
    id: string;
    type: "CHAT" | "ALERTS" | "DONATION_GOAL";
    name: string;
    config: Prisma.InputJsonValue;
  }> = [
    { id: "seed-widget-chat", type: "CHAT", name: "Чат", config: { maxMessages: 20, showAvatars: true, showBadges: true } },
    { id: "seed-widget-alerts", type: "ALERTS", name: "Алерты", config: { durationMs: 5000, volume: 0.8, soundUrl: "" } },
    { id: "seed-widget-donation-goal", type: "DONATION_GOAL", name: "Цель донатов", config: { goal: 10000, currency: "RUB" } },
  ];

  for (let i = 0; i < widgets.length; i += 1) {
    const widget = widgets[i];
    await prisma.widget.upsert({
      where: { id: widget.id },
      update: {},
      create: {
        id: widget.id,
        userId: streamer.id,
        type: widget.type,
        name: widget.name,
        config: widget.config,
        style: { color: "#ffffff", accent: "#7c3aed" },
        enabled: true,
        position: i,
      },
    });
  }

  const fresh = await prisma.user.findUniqueOrThrow({ where: { login: "Streamer" } });

  console.log("\n=== Seed завершён ===");
  console.log("Администратор: login=Admin (пароль из SEED_ADMIN_PASSWORD), role=SUPERADMIN");
  console.log("Стример:       login=Streamer (пароль из SEED_STREAMER_PASSWORD), role=USER");
  console.log(`OBS-токен стримера: ${fresh.obsWidgetToken}`);
  console.log(`OBS-ссылка виджетов: http://localhost:3000/obs/${fresh.obsWidgetToken}`);
  console.log("=====================\n");
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
