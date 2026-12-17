import dotenv from "dotenv";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));

/** Загружает `.env` из корня монорепозитория (ближайший найденный). */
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
  dotenv.config();
}
