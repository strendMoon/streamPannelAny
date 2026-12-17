import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from "node:crypto";
import { getEnv } from "../config/env.js";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12; // 96 бит — рекомендованный размер IV для GCM
const AUTH_TAG_LENGTH = 16; // 128 бит
const KEY_LENGTH = 32; // 256 бит
const VERSION_PREFIX = "v1";

/**
 * AES-256-GCM для шифрования OAuth-токенов в PostgreSQL.
 *
 * Формат хранения: `v1.<base64url( iv[12] | authTag[16] | ciphertext )>`.
 * - Новый случайный IV на каждый вызов (переиспользование nonce недопустимо).
 * - GCM — аутентифицированное шифрование: гарантирует и конфиденциальность,
 *   и целостность (подмена ciphertext приведёт к ошибке расшифровки).
 * - Префикс версии позволяет в будущем ротировать ключ/алгоритм.
 */

function resolveKey(): Buffer {
  const raw = getEnv().ENCRYPTION_KEY;
  if (!raw) throw new Error("ENCRYPTION_KEY не задан");

  // Поддерживаем base64 и hex. По умолчанию ожидается base64 (см. .env.example).
  const key = Buffer.from(raw, "base64");
  if (key.length !== KEY_LENGTH) {
    const hexKey = Buffer.from(raw, "hex");
    if (hexKey.length === KEY_LENGTH) return hexKey;
    throw new Error(
      `ENCRYPTION_KEY должен быть 32 байтами (base64 или hex), получено ${key.length} байт`,
    );
  }
  return key;
}

export function encryptSecret(plaintext: string): string {
  const key = resolveKey();
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);

  const ciphertext = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  const payload = Buffer.concat([iv, authTag, ciphertext]);
  return `${VERSION_PREFIX}.${payload.toString("base64url")}`;
}

export function decryptSecret(stored: string): string {
  const key = resolveKey();

  const dotIndex = stored.indexOf(".");
  const version = dotIndex === -1 ? VERSION_PREFIX : stored.slice(0, dotIndex);
  const data = dotIndex === -1 ? stored : stored.slice(dotIndex + 1);

  if (version !== VERSION_PREFIX) {
    throw new Error(`Неподдерживаемая версия шифра: "${version}"`);
  }

  const payload = Buffer.from(data, "base64url");
  if (payload.length < IV_LENGTH + AUTH_TAG_LENGTH) {
    throw new Error("Некорректная длина зашифрованных данных");
  }

  const iv = payload.subarray(0, IV_LENGTH);
  const authTag = payload.subarray(IV_LENGTH, IV_LENGTH + AUTH_TAG_LENGTH);
  const ciphertext = payload.subarray(IV_LENGTH + AUTH_TAG_LENGTH);

  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}
