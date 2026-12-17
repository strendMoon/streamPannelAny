import { api } from "../lib/api";
import { config } from "../config";

export async function logConsent(consentType: "PRIVACY_POLICY" | "COOKIES", documentVersion?: string): Promise<void> {
  try {
    await api.post("/api/consent", {
      consentType,
      documentVersion: documentVersion ?? config.privacyVersion,
    });
  } catch {
    /* согласие не критично для UI */
  }
}
