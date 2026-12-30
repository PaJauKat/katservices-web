import { existsSync } from "node:fs";
import path from "node:path";
import { loadEnvFile } from "node:process";

/**
 * Loads local env files for CLI scripts. Existing process env variables win
 * (Node's loadEnvFile does not overwrite values already present).
 */
export function loadLocalEnv(): void {
  const root = process.cwd();
  for (const file of [".env.local", ".env"]) {
    const full = path.join(root, file);
    if (!existsSync(full)) continue;
    try {
      loadEnvFile(full);
    } catch {
      /* ignore malformed env files */
    }
  }
}
