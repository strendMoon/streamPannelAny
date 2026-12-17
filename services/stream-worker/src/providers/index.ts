import type { AccountToken } from "../lib/contracts.js";
import type { Env } from "../config/env.js";
import { ProviderController } from "./base.js";
import { TwitchController } from "./twitch.js";
import { VkLiveController } from "./vklive.js";
import { YoutubeController } from "./youtube.js";
import { DonationAlertsController } from "./donationalerts.js";
import { KickController } from "./kick.js";

/** Фабрика контроллеров: по провайдеру из команды stream:start. */
export function createProviderController(userId: string, account: AccountToken, env: Env): ProviderController {
  switch (account.provider) {
    case "twitch":
      return new TwitchController(userId, account, env);
    case "vk_live":
      return new VkLiveController(userId, account, env);
    case "youtube":
      return new YoutubeController(userId, account, env);
    case "donationalerts":
      return new DonationAlertsController(userId, account, env);
    case "kick":
      return new KickController(userId, account, env);
  }
}
