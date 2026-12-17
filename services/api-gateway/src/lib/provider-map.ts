import type { OAuthProvider } from "@prisma/client";
import type { Provider } from "./pubsub.js";

/** Prisma-перечисление -> wire-значение ("VK_LIVE" -> "vk_live"). */
export function prismaToWire(provider: OAuthProvider): Provider {
  switch (provider) {
    case "VK_LIVE":
      return "vk_live";
    case "YOUTUBE":
      return "youtube";
    case "TWITCH":
      return "twitch";
    case "DONATIONALERTS":
      return "donationalerts";
    case "KICK":
      return "kick";
  }
}

/** wire-значение -> Prisma-перечисление ("vk_live" -> "VK_LIVE"). */
export function wireToPrisma(provider: Provider): OAuthProvider {
  switch (provider) {
    case "vk_live":
      return "VK_LIVE";
    case "youtube":
      return "YOUTUBE";
    case "twitch":
      return "TWITCH";
    case "donationalerts":
      return "DONATIONALERTS";
    case "kick":
      return "KICK";
  }
}
