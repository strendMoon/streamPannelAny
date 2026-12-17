import { api } from "../lib/api";
import type { LiveOverview, RestreamProvider, RestreamTargetPatch } from "../types";

export async function getLiveOverview(): Promise<LiveOverview> {
  const res = await api.get("/api/live");
  return res.data.data as LiveOverview;
}

export async function refreshLiveOverview(): Promise<LiveOverview> {
  const res = await api.post("/api/live/refresh");
  return res.data.data as LiveOverview;
}

export async function updateRestream(targets: Partial<Record<RestreamProvider, RestreamTargetPatch>>): Promise<LiveOverview> {
  const res = await api.put("/api/live/restream", { targets });
  return res.data.data as LiveOverview;
}

export async function getLiveOverviewByToken(obsToken: string): Promise<LiveOverview> {
  const res = await api.get(`/api/live/public/${encodeURIComponent(obsToken)}`);
  return res.data.data as LiveOverview;
}
