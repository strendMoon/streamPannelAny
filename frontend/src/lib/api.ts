import axios, { AxiosError, type AxiosInstance } from "axios";
import { useAuthStore } from "../store/auth";
import { config } from "../config";
import { notifyError } from "./notifications";

export const api: AxiosInstance = axios.create({
  baseURL: config.apiUrl,
  withCredentials: true,
});

// Обновление access token через refresh-cookie (raw axios — без интерцепторов)
let refreshPromise: Promise<string | null> | null = null;

export async function refreshAccessToken(): Promise<string | null> {
  if (!refreshPromise) {
    refreshPromise = axios
      .post(`${config.apiUrl}/api/auth/refresh`, {}, { withCredentials: true })
      .then((res) => {
        const token = res.data?.data?.accessToken as string | null;
        if (token) useAuthStore.getState().setAccessToken(token);
        return token;
      })
      .catch(() => null)
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

api.interceptors.request.use((cfg) => {
  const token = useAuthStore.getState().accessToken;
  if (token) cfg.headers.Authorization = `Bearer ${token}`;
  return cfg;
});

api.interceptors.response.use(
  (res) => res,
  async (error: AxiosError) => {
    const original = error.config as (typeof error.config & { _retry?: boolean }) | undefined;
    const status = error.response?.status;
    const data = error.response?.data as Record<string, unknown> | undefined;
    const nested = (data?.error ?? data) as Record<string, unknown> | undefined;
    // Не редиректим, если уже на странице входа (иначе — бесконечный цикл перезагрузок)
    const onLoginPage = window.location.pathname === "/login";

    // 403 BANNED → разлогин + редирект на экран с причиной и сроком
    if (status === 403 && (nested?.code === "BANNED" || data?.code === "BANNED")) {
      const until = (nested?.bannedUntil ?? data?.bannedUntil ?? null) as string | null;
      const reason = (nested?.banReason ?? data?.banReason ?? "") as string;
      useAuthStore.getState().logout();
      if (!onLoginPage) {
        const q = new URLSearchParams({ banned: "1" });
        if (until) q.set("until", until);
        if (reason) q.set("reason", reason);
        window.location.assign(`/login?${q.toString()}`);
      }
      return Promise.reject(error);
    }

    // 401 → попытка тихого обновления токена и повтор запроса
    const skipRetry = ["/api/auth/login", "/api/auth/register", "/api/auth/refresh", "/api/consent"].some((p) =>
      original?.url?.includes(p),
    );
    if (status === 401 && original && !original._retry && !skipRetry) {
      original._retry = true;
      const token = await refreshAccessToken();
      if (token) {
        original.headers = original.headers ?? {};
        original.headers.Authorization = `Bearer ${token}`;
        return api(original);
      }
      useAuthStore.getState().logout();
      if (!onLoginPage) {
        window.location.assign("/login");
      }
    }

    // Глобальный тост для неожиданных ошибок (5xx / сетевые) — 4xx обрабатываются локально
    if (!status || status >= 500) {
      notifyError(
        "Произошла ошибка",
        status ? `Сервер вернул ошибку ${status}` : "Не удалось связаться с сервером",
      );
    }

    return Promise.reject(error);
  },
);

export function extractError(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const d = err.response?.data as Record<string, unknown> | undefined;
    if (typeof d?.error === "string") {
      if (typeof d.message === "string" && d.message.length > 0) return d.message;
      return d.error;
    }
    const nested = (d?.error ?? d) as Record<string, unknown> | undefined;
    return (nested?.message as string) ?? (nested?.error as string) ?? err.message;
  }
  return err instanceof Error ? err.message : "Неизвестная ошибка";
}
