import { api } from "../lib/api";
import type { LayoutConfig } from "../types";

export async function getLayout(): Promise<LayoutConfig> {
  const res = await api.get("/api/workshop/layout");
  return res.data.layout as LayoutConfig;
}

export async function updateLayout(layout: Partial<LayoutConfig>): Promise<LayoutConfig> {
  const res = await api.put("/api/workshop/layout", { layout });
  return res.data.layout as LayoutConfig;
}

export async function resetLayout(): Promise<LayoutConfig> {
  const res = await api.post("/api/workshop/layout/reset");
  return res.data.layout as LayoutConfig;
}
