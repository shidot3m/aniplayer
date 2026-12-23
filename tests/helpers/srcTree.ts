import { readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

export const SRC_DIR = join(import.meta.dirname, "../../src");

/** Every file under `dir` whose name matches `pattern`, recursively. */
export function listSourceFiles(dir: string = SRC_DIR, pattern: RegExp = /\.(ts|tsx)$/): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) files.push(...listSourceFiles(full, pattern));
    else if (pattern.test(entry)) files.push(full);
  }
  return files;
}

/** Path relative to `src/`, always with forward slashes. */
export function toSrcRelative(path: string): string {
  return relative(SRC_DIR, path).replace(/\\/g, "/");
}
