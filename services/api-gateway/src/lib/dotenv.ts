import dotenv from "dotenv";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));

/**
 * Загружает `.env` из корня монорепозитория (или ближайшего найденного).
 * Идемпотентно: повторный вызов безвреден (dotenv не перезаписывает уже
 * заданные переменные при `override: false`).
 *
 * Важно для монорепозитория: при запуске через `pnpm --filter ...` рабочий
 * каталог — это каталог сервиса, поэтому опираемся на расположение файла,
 * а не на `process.cwd()`.
 */
export function loadEnvFile(): void {
  const candidates: string[] = [];

  let dir = SCRIPT_DIR;
  for (let i = 0; i < 8; i++) {
    candidates.push(join(dir, ".env"));
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  candidates.push(join(process.cwd(), ".env"));

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      dotenv.config({ path: candidate, override: false });
      return;
    }
  }

  // Фолбэк на стандартное поведение (`.env` в CWD)
  dotenv.config();
}
