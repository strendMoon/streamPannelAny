import { createHash, randomBytes } from "node:crypto";
import type { OAuthProvider, User } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import { getRedis } from "../../redis/client.js";
import { getEnv } from "../../config/env.js";
import { encryptSecret } from "../../lib/crypto.util.js";
import { createSession, revokeAllUserSessions } from "../../lib/session.js";
import { signRefreshToken, sha256, generateObsToken } from "../../lib/tokens.js";
import { resolveUserBan } from "../../lib/user-status.js";
import { toPublicUser, type PublicUser } from "../../lib/user-presenter.js";
import { parseDurationToSeconds } from "../../lib/duration.js";
import { getProviderConfigs, type ProviderConfig } from "./providers.js";
import { startStreamForUser } from "../../realtime/commands.js";
import { syncKickStreamKey } from "../live/live.kick-sync.js";

const STATE_PREFIX = "oauth:state:";
const STATE_TTL_SECONDS = 600; // 10 минут на завершение редиректа

export type OAuthPurpose = "login" | "link";

interface StoredState {
  provider: OAuthProvider;
  purpose: OAuthPurpose;
  userId?: string;
  redirectTo: string;
  /** PKCE code_verifier (для Kick) */
  codeVerifier?: string;
}

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  // Twitch отдаёт scope массивом, Google/DA — строкой через пробел
  scope?: string | string[];
  token_type?: string;
}

/** Нормализует scope в строку (или null). */
function normalizeScope(scope: string | string[] | undefined): string | null {
  if (!scope) return null;
  if (Array.isArray(scope)) return scope.join(" ");
  return scope;
}

export interface OAuthResult {
  refreshToken: string;
  user: PublicUser;
  redirectTo: string;
  isNewUser: boolean;
}

/**
 * Строит authorize-URL и сохраняет одноразовый `state` в Redis
 * (защита OAuth-потока от CSRF и фишинга).
 */
export async function buildAuthorizeUrl(
  provider: OAuthProvider,
  opts: { purpose: OAuthPurpose; userId?: string; redirectTo: string },
): Promise<{ url: string; state: string }> {
  const cfg = getProviderConfigs()[provider];

  // Явная ошибка вместо загадочного «unsupported_grant_type» от провайдера
  if (!cfg.clientId || !cfg.clientSecret) {
    throw new AppError(
      400,
      "OAUTH_NOT_CONFIGURED",
      `Провайдер ${cfg.name} не настроен: укажите CLIENT_ID и CLIENT_SECRET в .env`,
    );
  }

  const state = randomBytes(32).toString("base64url");

  // PKCE (обязателен для Kick): code_verifier + code_challenge=S256
  let codeVerifier: string | undefined;
  let codeChallenge: string | undefined;
  if (cfg.pkce) {
    codeVerifier = randomBytes(48).toString("base64url");
    codeChallenge = createHash("sha256").update(codeVerifier).digest("base64url");
  }

  const stored: StoredState = {
    provider,
    purpose: opts.purpose,
    userId: opts.userId,
    redirectTo: opts.redirectTo,
    codeVerifier,
  };
  await getRedis().set(`${STATE_PREFIX}${state}`, JSON.stringify(stored), "EX", STATE_TTL_SECONDS);

  const url = new URL(cfg.authorizeUrl);
  url.searchParams.set("client_id", cfg.clientId);
  url.searchParams.set("redirect_uri", cfg.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", cfg.scopes.join(" "));
  url.searchParams.set("state", state);
  if (codeChallenge) {
    url.searchParams.set("code_challenge", codeChallenge);
    url.searchParams.set("code_challenge_method", "S256");
  }
  for (const [key, value] of Object.entries(cfg.extraAuthParams ?? {})) {
    url.searchParams.set(key, value);
  }

  return { url: url.toString(), state };
}

async function exchangeCode(cfg: ProviderConfig, code: string, codeVerifier?: string): Promise<TokenResponse> {
  const params = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: cfg.redirectUri,
  });
  if (codeVerifier) params.set("code_verifier", codeVerifier);

  const headers: Record<string, string> = {
    "Content-Type": "application/x-www-form-urlencoded",
    Accept: "application/json",
  };
  if (cfg.tokenAuth === "basic") {
    // VK Video Live: client-креды передаются в Authorization: Basic
    const basic = Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString("base64");
    headers.Authorization = `Basic ${basic}`;
  } else {
    params.set("client_id", cfg.clientId);
    params.set("client_secret", cfg.clientSecret);
  }

  const res = await fetch(cfg.tokenUrl, {
    method: "POST",
    headers,
    body: params.toString(),
  });

  const text = await res.text();
  if (!res.ok) {
    throw new AppError(502, "OAUTH_EXCHANGE_FAILED", `Ошибка обмена кода у ${cfg.provider}`, {
      status: res.status,
      detail: text.slice(0, 500),
    });
  }
  return JSON.parse(text) as TokenResponse;
}

function computeExpiresAt(expiresInSeconds?: number): Date | null {
  return expiresInSeconds ? new Date(Date.now() + expiresInSeconds * 1000) : null;
}

export async function handleCallback(
  provider: OAuthProvider,
  code: string,
  state: string,
  ip: string,
  userAgent: string,
): Promise<OAuthResult> {
  // 1. Проверяем одноразовый state (GETDEL — атомарное чтение+удаление)
  const rawState = await getRedis().getdel(`${STATE_PREFIX}${state}`);
  if (!rawState) {
    throw new AppError(400, "INVALID_STATE", "Недействительный или истёкший state");
  }
  const stored = JSON.parse(rawState) as StoredState;
  if (stored.provider !== provider) {
    throw new AppError(400, "INVALID_STATE", "state не соответствует провайдеру");
  }

  const cfg = getProviderConfigs()[provider];

  // 2. Обмен code на токены
  const tokens = await exchangeCode(cfg, code, stored.codeVerifier);

  // 3. Получаем внешний ID пользователя
  const info = await cfg.fetchUser(tokens.access_token);
  if (!info.providerUserId) {
    throw new AppError(502, "OAUTH_USERINFO_FAILED", `Не удалось получить ID пользователя у ${cfg.provider}`);
  }

  // 4. Определяем пользователя: привязка или вход
  let user: User;
  let isNewUser = false;

  if (stored.purpose === "link" && stored.userId) {
    user = await prisma.user.findUniqueOrThrow({ where: { id: stored.userId } });
  } else {
    const existing = await prisma.oAuthAccount.findUnique({
      where: { provider_providerUserId: { provider, providerUserId: info.providerUserId } },
      include: { user: true },
    });
    if (existing) {
      user = existing.user;
    } else {
      user = await prisma.user.create({
        data: {
          login: `${provider.toLowerCase()}_${info.providerUserId}`,
          nickname: info.nickname ?? `User-${info.providerUserId.slice(0, 8)}`,
          // OAuth-only: пароль не задан, вход по паролю недоступен до установки
          passwordHash: "!oauth-only!",
          role: "USER",
          status: "ACTIVE",
          forcePasswordChange: false,
          obsWidgetToken: generateObsToken(),
        },
      });
      isNewUser = true;
    }
  }

  // 5. Проверка бана
  const ban = await resolveUserBan(user);
  if (ban.banned) {
    await revokeAllUserSessions(user.id);
    throw new AppError(403, "BANNED", "Аккаунт заблокирован", {
      bannedUntil: ban.bannedUntil?.toISOString() ?? null,
      banReason: ban.banReason,
    });
  }

  // 6. Сохраняем/обновляем OAuth-аккаунт (токены шифруются AES-256-GCM)
  const expiresAt = computeExpiresAt(tokens.expires_in);
  const scope = normalizeScope(tokens.scope);
  await prisma.oAuthAccount.upsert({
    where: { userId_provider: { userId: user.id, provider } },
    update: {
      providerUserId: info.providerUserId,
      encryptedAccessToken: encryptSecret(tokens.access_token),
      encryptedRefreshToken: tokens.refresh_token ? encryptSecret(tokens.refresh_token) : null,
      expiresAt,
      scope,
      metadata: info.metadata ?? {},
    },
    create: {
      userId: user.id,
      provider,
      providerUserId: info.providerUserId,
      encryptedAccessToken: encryptSecret(tokens.access_token),
      encryptedRefreshToken: tokens.refresh_token ? encryptSecret(tokens.refresh_token) : null,
      expiresAt,
      scope,
      metadata: info.metadata ?? {},
    },
  });

  // Kick: если выдан scope streamkey:read — сохраняем актуальный ключ потока
  // в настройки рестрима (в зашифрованном виде).
  if (provider === "KICK" && info.restreamKey) {
    await syncKickStreamKey(user.id, info.restreamKey).catch(() => {});
  }

  // Перезапускаем поток событий, чтобы stream-worker подхватил новую платформу
  // (например, сразу после привязки Twitch начал слушать его чат).
  void startStreamForUser(user.id).catch(() => {});

  // 7. Сессия + JWT
  const { sid } = await createSession({ userId: user.id, role: user.role, userAgent, ipAddress: ip });
  const refreshToken = signRefreshToken({ userId: user.id, sid });

  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: sha256(refreshToken),
      expiresAt: new Date(Date.now() + parseDurationToSeconds(getEnv().REFRESH_TOKEN_TTL) * 1000),
      userAgent,
      ipAddress: ip,
    },
  });

  return {
    refreshToken,
    user: toPublicUser(user),
    redirectTo: stored.redirectTo,
    isNewUser,
  };
}

/** Валидирует и нормализует целевой URL редиректа (только доверенные origin). */
export function safeRedirect(target: string | undefined): string {
  const env = getEnv();
  const fallback = env.FRONTEND_URL;
  if (!target) return fallback;

  const allowedOrigins = new Set(
    [env.FRONTEND_URL, ...env.CORS_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean)].map(
      (o) => new URL(o).origin,
    ),
  );

  try {
    const url = new URL(target);
    return allowedOrigins.has(url.origin) ? url.toString() : fallback;
  } catch {
    return fallback;
  }
}
