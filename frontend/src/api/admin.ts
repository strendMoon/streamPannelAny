import { api } from "../lib/api";
import type {
  AdminStats,
  AdminUser,
  AuditLogEntry,
  ErrorLog,
  ErrorLogDetail,
  Paginated,
} from "../types";

export async function getStats(): Promise<AdminStats> {
  const res = await api.get("/api/admin/stats");
  return res.data as AdminStats;
}

export async function listUsers(params: {
  search?: string;
  status?: string;
  role?: string;
  page?: number;
  pageSize?: number;
}): Promise<Paginated<AdminUser>> {
  const res = await api.get("/api/admin/users", { params });
  return res.data as Paginated<AdminUser>;
}

export async function banUser(id: string, payload: { durationDays?: number | null; customUntil?: string | null; reason: string }) {
  const res = await api.post(`/api/admin/users/${id}/ban`, payload);
  return res.data as AdminUser;
}

export async function unbanUser(id: string) {
  const res = await api.post(`/api/admin/users/${id}/unban`);
  return res.data as AdminUser;
}

export async function updateUser(id: string, payload: { nickname?: string; role?: string; forcePasswordChange?: boolean }) {
  const res = await api.patch(`/api/admin/users/${id}`, payload);
  return res.data as AdminUser;
}

export async function deleteUser(id: string): Promise<void> {
  await api.delete(`/api/admin/users/${id}`);
}

export async function listErrors(params: {
  service?: string;
  level?: string;
  isResolved?: boolean;
  page?: number;
  pageSize?: number;
}): Promise<Paginated<ErrorLog>> {
  const res = await api.get("/api/admin/errors", { params });
  return res.data as Paginated<ErrorLog>;
}

export async function getErrorDetail(id: string): Promise<ErrorLogDetail> {
  const res = await api.get(`/api/admin/errors/${id}`);
  return res.data as ErrorLogDetail;
}

export async function resolveError(id: string): Promise<ErrorLogDetail> {
  const res = await api.patch(`/api/admin/errors/${id}/resolve`);
  return res.data as ErrorLogDetail;
}

export async function listAudit(params: { page?: number; pageSize?: number }): Promise<Paginated<AuditLogEntry>> {
  const res = await api.get("/api/admin/audit", { params });
  return res.data as Paginated<AuditLogEntry>;
}

export async function broadcastNotification(payload: {
  title: string;
  message?: string;
  level?: "info" | "success" | "warning" | "error";
  type?: string;
}): Promise<{ delivered: number; online: number }> {
  const res = await api.post("/api/admin/notifications/broadcast", payload);
  return res.data as { delivered: number; online: number };
}
