import { api } from "../lib/api";
import type { Provider } from "../types";

export async function sendChatMessage(message: string, providers?: Provider[]) {
  const res = await api.post("/api/chat/send", { message, providers });
  return res.data as { requestId: string; results: { provider: Provider; ok: boolean; error?: string }[] };
}

export async function moderateChat(input: {
  provider: Provider;
  action: "timeout" | "ban" | "unban";
  targetUserId: string;
  targetNickname?: string;
  durationSeconds?: number;
}) {
  const res = await api.post("/api/chat/moderate", input);
  return res.data as { requestId: string; results: { provider: Provider; ok: boolean; error?: string }[] };
}
