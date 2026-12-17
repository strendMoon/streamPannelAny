import { prisma } from "../lib/prisma.js";
import { publishCommand } from "../lib/pubsub.js";
import { prismaToWire } from "../lib/provider-map.js";

/**
 * Публикация команд в stream-worker (канал stream:commands).
 */

export async function startStreamForUser(userId: string): Promise<void> {
  const accounts = await prisma.oAuthAccount.findMany({ where: { userId } });
  if (accounts.length === 0) return;

  await publishCommand({
    type: "stream:start",
    userId,
    accounts: accounts.map((a) => ({
      provider: prismaToWire(a.provider),
      encryptedAccessToken: a.encryptedAccessToken,
      encryptedRefreshToken: a.encryptedRefreshToken,
      expiresAt: a.expiresAt?.toISOString() ?? null,
    })),
    emittedAt: new Date().toISOString(),
  });
}

export async function stopStreamForUser(userId: string): Promise<void> {
  await publishCommand({
    type: "stream:stop",
    userId,
    emittedAt: new Date().toISOString(),
  });
}
