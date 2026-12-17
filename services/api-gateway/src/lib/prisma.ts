import { PrismaClient } from "@prisma/client";

/**
 * Единый инстанс PrismaClient на процесс.
 * В production используйте ленивое подключение и, при необходимости, пул.
 */
export const prisma = new PrismaClient();
