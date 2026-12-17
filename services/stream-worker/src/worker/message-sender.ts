import type { DeliveryResult, Provider } from "../lib/contracts.js";
import type { ProviderController } from "../providers/base.js";

interface Target {
  provider: Provider;
  controller: ProviderController;
}

/**
 * Параллельная отправка сообщения во все выбранные чаты.
 * `Promise.allSettled` гарантирует, что сбой одной платформы не отменяет
 * доставку в остальные, и возвращает статус по каждой платформе.
 */
export async function sendMessageToProviders(
  targets: Target[],
  message: string,
): Promise<DeliveryResult[]> {
  const settled = await Promise.allSettled(
    targets.map(async (t) => {
      await t.controller.sendMessage(message);
      return t.provider;
    }),
  );

  return settled.map((r, i) => {
    const provider = targets[i].provider;
    if (r.status === "fulfilled") return { provider, ok: true };
    return {
      provider,
      ok: false,
      error: r.reason instanceof Error ? r.reason.message : String(r.reason),
    };
  });
}
