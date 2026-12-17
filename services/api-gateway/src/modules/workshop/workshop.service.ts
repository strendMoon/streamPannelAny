import type { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import { normalizeLayoutConfig, DEFAULT_LAYOUT_CONFIG, type LayoutConfig } from "../../lib/layout.js";

export async function getLayout(userId: string): Promise<LayoutConfig> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { layoutConfig: true },
  });
  if (!user) throw new AppError(404, "NOT_FOUND", "Пользователь не найден");
  return normalizeLayoutConfig(user.layoutConfig);
}

export async function updateLayout(userId: string, input: Partial<LayoutConfig>): Promise<LayoutConfig> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { layoutConfig: true },
  });
  if (!user) throw new AppError(404, "NOT_FOUND", "Пользователь не найден");

  // Частичное обновление поверх текущей раскладки
  const current = normalizeLayoutConfig(user.layoutConfig);
  const merged = { ...current, ...input } as LayoutConfig;

  await prisma.user.update({
    where: { id: userId },
    data: { layoutConfig: merged as unknown as Prisma.InputJsonValue },
  });

  return merged;
}

export async function resetLayout(userId: string): Promise<LayoutConfig> {
  await prisma.user.update({
    where: { id: userId },
    data: { layoutConfig: DEFAULT_LAYOUT_CONFIG as unknown as Prisma.InputJsonValue },
  });
  return DEFAULT_LAYOUT_CONFIG;
}
