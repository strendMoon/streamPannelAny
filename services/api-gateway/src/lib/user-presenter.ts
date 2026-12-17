import type { User } from "@prisma/client";

/** Публичная проекция пользователя для API (не содержит ПДн/пароля). */
export interface PublicUser {
  id: string;
  nickname: string;
  login: string;
  role: "user" | "superadmin";
  status: "active" | "banned";
  bannedUntil: string | null;
  banReason: string | null;
  forcePasswordChange: boolean;
  createdAt: string;
}

export function toPublicUser(user: User): PublicUser {
  return {
    id: user.id,
    nickname: user.nickname,
    login: user.login,
    role: user.role === "SUPERADMIN" ? "superadmin" : "user",
    status: user.status === "BANNED" ? "banned" : "active",
    bannedUntil: user.bannedUntil?.toISOString() ?? null,
    banReason: user.banReason,
    forcePasswordChange: user.forcePasswordChange,
    createdAt: user.createdAt.toISOString(),
  };
}
