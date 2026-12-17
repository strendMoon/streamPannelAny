import type { OAuthProvider } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import { toPublicUser } from "../../lib/user-presenter.js";
import { generateObsToken } from "../../lib/tokens.js";
import { revokeAllUserSessions } from "../../lib/session.js";
import { publishRevokeSessions } from "../../lib/pubsub.js";
import { getEnv } from "../../config/env.js";
import { decryptSecret } from "../../lib/crypto.util.js";
import { getProviderConfigs } from "../oauth/providers.js";
import { syncKickStreamKey } from "../live/live.kick-sync.js";

function widgetUrls(token: string) {
  const base = getEnv().FRONTEND_URL.replace(/\/$/, "");
  return {
    obsChatUrl: `${base}/widget/chat/${token}`,
    obsAlertsUrl: `${base}/widget/alerts/${token}`,
  };
}

export async function getProfile(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      oauthAccounts: {
        select: {
          provider: true,
          providerUserId: true,
          metadata: true,
          scope: true,
          expiresAt: true,
          createdAt: true,
        },
      },
    },
  });
  if (!user) throw new AppError(404, "NOT_FOUND", "Пользователь не найден");

  const platforms = { vkLive: false, youtube: false, twitch: false, donationalerts: false, kick: false };
  for (const acc of user.oauthAccounts) {
    if (acc.provider === "VK_LIVE") platforms.vkLive = true;
    else if (acc.provider === "YOUTUBE") platforms.youtube = true;
    else if (acc.provider === "TWITCH") platforms.twitch = true;
    else if (acc.provider === "DONATIONALERTS") platforms.donationalerts = true;
    else if (acc.provider === "KICK") platforms.kick = true;
  }

  return {
    user: toPublicUser(user),
    platforms,
    connections: user.oauthAccounts,
    obsWidgetToken: user.obsWidgetToken,
    ...widgetUrls(user.obsWidgetToken),
  };
}

export async function refreshPlatformData(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { oauthAccounts: true },
  });
  if (!user) throw new AppError(404, "NOT_FOUND", "Пользователь не найден");

  const cfgs = getProviderConfigs();
  for (const acc of user.oauthAccounts) {
    try {
      const token = decryptSecret(acc.encryptedAccessToken);
      const info = await cfgs[acc.provider].fetchUser(token);
      if (info.metadata) {
        await prisma.oAuthAccount.update({
          where: { id: acc.id },
          data: { metadata: info.metadata },
        });
      }
      if (acc.provider === "KICK" && info.restreamKey) {
        await syncKickStreamKey(userId, info.restreamKey).catch(() => {});
      }
    } catch {
      /* токен истёк / API недоступен — оставляем прежние данные */
    }
  }
  return getProfile(userId);
}

export async function reissueToken(userId: string) {
  const obsWidgetToken = generateObsToken();
  await prisma.user.update({ where: { id: userId }, data: { obsWidgetToken } });
  await publishRevokeSessions(userId, "admin_action");
  return { obsWidgetToken, ...widgetUrls(obsWidgetToken) };
}

export async function unlinkProvider(userId: string, provider: OAuthProvider) {
  await prisma.oAuthAccount.deleteMany({ where: { userId, provider } });
}

export async function deleteAccount(userId: string) {
  await revokeAllUserSessions(userId);
  await publishRevokeSessions(userId, "delete");
  await prisma.user.delete({ where: { id: userId } });
}
