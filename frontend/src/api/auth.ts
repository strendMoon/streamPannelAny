import { api, refreshAccessToken } from "../lib/api";
import { useAuthStore } from "../store/auth";
import type { User } from "../types";

export async function login(login: string, password: string): Promise<User> {
  const res = await api.post("/api/auth/login", { login, password });
  const { accessToken, user } = res.data.data as { accessToken: string; user: User };
  useAuthStore.getState().setSession(accessToken, user);
  return user;
}

export async function register(input: {
  login: string;
  password: string;
  nickname: string;
  acceptPrivacy: boolean;
}): Promise<User> {
  const res = await api.post("/api/auth/register", { ...input, privacyPolicyVersion: "1.0" });
  const { accessToken, user } = res.data.data as { accessToken: string; user: User };
  useAuthStore.getState().setSession(accessToken, user);
  return user;
}

export async function logout(): Promise<void> {
  try {
    await api.post("/api/auth/logout");
  } finally {
    useAuthStore.getState().logout();
  }
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  await api.post("/api/auth/change-password", { currentPassword, newPassword });
}

export async function initAuth(): Promise<void> {
  try {
    // Восстанавливаем сессию через refresh-cookie (мягкий ответ: token=null, если гостя нет)
    const token = await refreshAccessToken();
    if (token) {
      const res = await api.get("/api/auth/me");
      useAuthStore.getState().setUser(res.data.data.user as User);
    }
  } catch {
    /* нет сессии — остаёмся гостем */
  } finally {
    useAuthStore.getState().setInitialized(true);
  }
}
