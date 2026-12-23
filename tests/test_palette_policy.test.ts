import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const REPO_ROOT = resolve(import.meta.dirname, "..");
const SRC = join(REPO_ROOT, "src");

/** Values of the retired stock palette: the night-cinema layer replaced them. */
const RETIRED = ["rose-", "#e11d48", "#090a0f"] as const;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx|css)$/.test(entry.name) ? [path] : [];
  });
}

function retiredValuesIn(text: string): string[] {
  return RETIRED.filter((value) => text.includes(value));
}

describe("palette policy", () => {
  it("detects every retired value, so the policy cannot go blind", () => {
    expect(retiredValuesIn('className="bg-rose-500"')).toEqual(["rose-"]);
    expect(retiredValuesIn("--color-rose-600: #e11d48;")).toEqual(["rose-", "#e11d48"]);
    expect(retiredValuesIn("background: #090a0f;")).toEqual(["#090a0f"]);
    expect(retiredValuesIn("--color-accent: var(--accent);")).toEqual([]);
  });

  it("keeps the retired rose palette out of src", () => {
    const files = sourceFiles(SRC);
    expect(files.length).toBeGreaterThan(0);

    const offenders = files.flatMap((file) =>
      retiredValuesIn(readFileSync(file, "utf8")).map(
        (value) => `${relative(REPO_ROOT, file)}: ${value}`,
      ),
    );

    expect(offenders).toEqual([]);
  });
});
