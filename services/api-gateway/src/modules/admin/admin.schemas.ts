import { z } from "zod";

// ---------------------------------------------------------------------------
// Общие / параметры
// ---------------------------------------------------------------------------

export const idParamsSchema = z.object({
  id: z.string().min(1),
});

// ---------------------------------------------------------------------------
// Пользователи
// ---------------------------------------------------------------------------

export const listUsersQuerySchema = z.object({
  search: z.string().trim().max(128).optional(),
  status: z.enum(["ACTIVE", "BANNED"]).optional(),
  role: z.enum(["USER", "SUPERADMIN"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const banUserBodySchema = z
  .object({
    // null — бессрочный бан; число — дней (любое положительное целое)
    durationDays: z.number().int().positive().nullable().optional(),
    // точная дата ISO 8601 («Свой вариант»)
    customUntil: z.string().datetime({ offset: true }).nullable().optional(),
    reason: z.string().trim().min(1).max(500),
  })
  .superRefine((data, ctx) => {
    if (data.customUntil) {
      const d = new Date(data.customUntil);
      if (Number.isNaN(d.getTime())) {
        ctx.addIssue({ code: "custom", path: ["customUntil"], message: "Некорректная дата" });
      } else if (d.getTime() <= Date.now()) {
        ctx.addIssue({ code: "custom", path: ["customUntil"], message: "Дата должна быть в будущем" });
      }
    }
  });

export const updateUserBodySchema = z
  .object({
    nickname: z.string().trim().min(1).max(64).optional(),
    role: z.enum(["USER", "SUPERADMIN"]).optional(),
    forcePasswordChange: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, { message: "Нет полей для обновления" });

export const changeOwnPasswordBodySchema = z.object({
  currentPassword: z.string().min(1).max(256),
  newPassword: z.string().min(8).max(256),
});

// ---------------------------------------------------------------------------
// Ошибки / аудит
// ---------------------------------------------------------------------------

export const listErrorsQuerySchema = z.object({
  service: z.enum(["api-gateway", "stream-worker"]).optional(),
  level: z.enum(["ERROR", "WARN", "FATAL"]).optional(),
  isResolved: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const listAuditQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

// ---------------------------------------------------------------------------
// Response-схемы (для сериализации и Swagger)
// ---------------------------------------------------------------------------

export const platformFlagsSchema = z.object({
  vkLive: z.boolean(),
  youtube: z.boolean(),
  twitch: z.boolean(),
  donationalerts: z.boolean(),
  kick: z.boolean(),
});

export const adminUserSchema = z.object({
  id: z.string(),
  nickname: z.string(),
  role: z.enum(["USER", "SUPERADMIN"]),
  status: z.enum(["ACTIVE", "BANNED"]),
  bannedUntil: z.string().nullable(),
  banReason: z.string().nullable(),
  platforms: platformFlagsSchema,
  createdAt: z.string(),
});

export const adminUserListResponseSchema = z.object({
  items: z.array(adminUserSchema),
  total: z.number(),
  page: z.number(),
  pageSize: z.number(),
});

export const statsResponseSchema = z.object({
  users: z.object({
    total: z.number(),
    active: z.number(),
    banned: z.number(),
  }),
  platforms: z.object({
    vkLive: z.number(),
    youtube: z.number(),
    twitch: z.number(),
    donationalerts: z.number(),
    kick: z.number(),
  }),
  unresolvedErrorsLast24h: z.number(),
});

export const okResponseSchema = z.object({
  ok: z.literal(true),
});

export const reissueTokenResponseSchema = z.object({
  id: z.string(),
  obsWidgetToken: z.string(),
});

export const errorListItemSchema = z.object({
  id: z.string(),
  service: z.enum(["api-gateway", "stream-worker"]),
  level: z.enum(["ERROR", "WARN", "FATAL"]),
  requestId: z.string().nullable(),
  userId: z.string().nullable(),
  routeOrSource: z.string(),
  message: z.string(),
  isResolved: z.boolean(),
  createdAt: z.string(),
});

export const errorDetailSchema = errorListItemSchema.extend({
  stackTrace: z.string().nullable(),
  context: z.any().nullable(),
});

export const errorListResponseSchema = z.object({
  items: z.array(errorListItemSchema),
  total: z.number(),
  page: z.number(),
  pageSize: z.number(),
});

export const cleanupResponseSchema = z.object({
  deletedCount: z.number(),
});

export const auditLogSchema = z.object({
  id: z.string(),
  action: z.string(),
  targetType: z.string().nullable(),
  targetId: z.string().nullable(),
  details: z.any(),
  ipAddress: z.string().nullable(),
  createdAt: z.string(),
  admin: z
    .object({
      id: z.string(),
      login: z.string(),
      nickname: z.string(),
    })
    .nullable(),
});

export const auditListResponseSchema = z.object({
  items: z.array(auditLogSchema),
  total: z.number(),
  page: z.number(),
  pageSize: z.number(),
});
