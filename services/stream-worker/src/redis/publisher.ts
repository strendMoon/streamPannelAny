import { getRedis } from "./client.js";
import {
  CHANNELS,
  type StreamEvent,
  type SendReply,
  type TokenUpdated,
  type WorkerSystemError,
} from "../lib/contracts.js";

export async function publishEvent(userId: string, event: StreamEvent): Promise<void> {
  await getRedis().publish(`${CHANNELS.EVENTS_PREFIX}${userId}`, JSON.stringify(event));
}

export async function publishSendReply(reply: SendReply): Promise<void> {
  await getRedis().publish(CHANNELS.SEND_REPLY, JSON.stringify(reply));
}

export async function publishTokenUpdated(payload: TokenUpdated): Promise<void> {
  await getRedis().publish(CHANNELS.TOKEN_UPDATED, JSON.stringify(payload));
}

export async function publishSystemError(payload: WorkerSystemError): Promise<void> {
  await getRedis().publish(CHANNELS.SYSTEM_ERROR, JSON.stringify(payload));
}
