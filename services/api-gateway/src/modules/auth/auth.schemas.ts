import { z } from "zod";

export const loginSchema = z.object({
  login: z.string().trim().min(1).max(128),
  password: z.string().min(1).max(256),
});

export const registerSchema = z.object({
  login: z
    .string()
    .trim()
    .min(3)
    .max(128)
    .regex(/^[a-zA-Z0-9._-]+$/, "Логин может содержать только латиницу, цифры, точку, дефис и подчёркивание"),
  password: z.string().min(8).max(256),
  nickname: z.string().trim().min(1).max(64),
  acceptPrivacy: z.literal(true, {
    errorMap: () => ({ message: "Требуется согласие на обработку персональных данных" }),
  }),
  privacyPolicyVersion: z.string().max(64).optional(),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(256),
  newPassword: z.string().min(8).max(256),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
