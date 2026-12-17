import { z } from "zod";

export const sendChatSchema = z.object({
  message: z.string().trim().min(1).max(500),
  // Если не указано — отправка во все подключённые платформы
  providers: z.array(z.enum(["vk_live", "youtube", "twitch", "donationalerts", "kick"])).min(1).optional(),
});

export const chatSendResultSchema = z.object({
  requestId: z.string(),
  results: z.array(
    z.object({
      provider: z.enum(["vk_live", "youtube", "twitch", "donationalerts", "kick"]),
      ok: z.boolean(),
      error: z.string().optional(),
    }),
  ),
});

export const moderateChatSchema = z.object({
  provider: z.enum(["vk_live", "youtube", "twitch", "donationalerts", "kick"]),
  action: z.enum(["timeout", "ban", "unban"]),
  targetUserId: z.string().min(1).max(200),
  targetNickname: z.string().max(100).optional(),
  durationSeconds: z.number().int().min(1).max(86400).optional(),
});
