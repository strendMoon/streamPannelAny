import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { getEnv } from "../config/env.js";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;
const KEY_LENGTH = 32;
const VERSION_PREFIX = "v1";

function resolveKey(): Buffer {
  const raw = getEnv().ENCRYPTION_KEY;
  if (!raw) throw new Error("ENCRYPTION_KEY не задан");

  const key = Buffer.from(raw, "base64");
  if (key.length === KEY_LENGTH) return key;

  const hexKey = Buffer.from(raw, "hex");
  if (hexKey.length === KEY_LENGTH) return hexKey;

  throw new Error(`ENCRYPTION_KEY должен быть 32 байтами (base64 или hex), получено ${key.length}`);
}

export function encryptSecret(plaintext: string): string {
  const key = resolveKey();
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${VERSION_PREFIX}.${Buffer.concat([iv, authTag, ciphertext]).toString("base64url")}`;
}

export function decryptSecret(stored: string): string {
  const key = resolveKey();
  const dotIndex = stored.indexOf(".");
  const version = dotIndex === -1 ? VERSION_PREFIX : stored.slice(0, dotIndex);
  const data = dotIndex === -1 ? stored : stored.slice(dotIndex + 1);

  if (version !== VERSION_PREFIX) throw new Error(`Неподдерживаемая версия шифра: "${version}"`);

  const payload = Buffer.from(data, "base64url");
  const iv = payload.subarray(0, IV_LENGTH);
  const authTag = payload.subarray(IV_LENGTH, IV_LENGTH + AUTH_TAG_LENGTH);
  const ciphertext = payload.subarray(IV_LENGTH + AUTH_TAG_LENGTH);

  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}
