import argon2, { type Options } from "argon2";

/**
 * Argon2id — рекомендуемый для хэширования паролей алгоритм.
 * memoryCost 64 MiB, timeCost 3, parallelism 1 — разумный баланс
 * безопасности и скорости для OWASP-рекомендаций.
 */
const HASH_OPTIONS: Options = {
  type: argon2.argon2id,
  memoryCost: 2 ** 16,
  timeCost: 3,
  parallelism: 1,
};

export function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, HASH_OPTIONS);
}

/** Никогда не бросает: неверный пароль возвращает `false`. */
export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

export function needsRehash(hash: string): boolean {
  try {
    return argon2.needsRehash(hash, HASH_OPTIONS);
  } catch {
    return true;
  }
}
