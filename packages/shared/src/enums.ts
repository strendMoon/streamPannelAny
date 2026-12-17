// Единый источник правды для перечислений.
// Значения совпадают с `@map` в schema.prisma — можно безопасно
// пересылать по Redis Pub/Sub между api-gateway и stream-worker.

export const Role = {
  USER: "user",
  SUPERADMIN: "superadmin",
} as const;
export type Role = (typeof Role)[keyof typeof Role];

export const UserStatus = {
  ACTIVE: "active",
  BANNED: "banned",
} as const;
export type UserStatus = (typeof UserStatus)[keyof typeof UserStatus];

export const OAuthProvider = {
  VK_LIVE: "vk_live",
  YOUTUBE: "youtube",
  TWITCH: "twitch",
  DONATIONALERTS: "donationalerts",
} as const;
export type OAuthProvider = (typeof OAuthProvider)[keyof typeof OAuthProvider];

export const ConsentType = {
  PRIVACY_POLICY: "privacy_policy",
  COOKIES: "cookies",
} as const;
export type ConsentType = (typeof ConsentType)[keyof typeof ConsentType];

export const ServiceName = {
  API_GATEWAY: "api-gateway",
  STREAM_WORKER: "stream-worker",
} as const;
export type ServiceName = (typeof ServiceName)[keyof typeof ServiceName];

export const LogLevel = {
  ERROR: "error",
  WARN: "warn",
  FATAL: "fatal",
} as const;
export type LogLevel = (typeof LogLevel)[keyof typeof LogLevel];

export const WidgetType = {
  CHAT: "chat",
  ALERTS: "alerts",
  DONATION_GOAL: "donation_goal",
  RECENT_FOLLOWERS: "recent_followers",
  RECENT_SUBSCRIBERS: "recent_subscribers",
  CUSTOM: "custom",
} as const;
export type WidgetType = (typeof WidgetType)[keyof typeof WidgetType];
