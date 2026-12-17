import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma.js";

/**
 * Журналирование действий суперпользователя (152-ФЗ + аудит).
 * Все мутирующие действия админа обязаны вызывать этот хелпер.
 */
export async function logAdminAction(
  adminId: string,
  action: string,
  targetType: string | null,
  targetId: string | null,
  details: Prisma.InputJsonValue,
  ipAddress: string | null,
): Promise<void> {
  await prisma.auditLog.create({
    data: {
      adminId,
      action,
      targetType,
      targetId,
      details,
      ipAddress,
    },
  });
}
