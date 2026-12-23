import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { listSourceFiles, SRC_DIR, toSrcRelative } from "./helpers/srcTree";

/** Values of the retired stock palette: the night-cinema layer replaced them. */
const RETIRED = [
  // A Tailwind rose utility, not any word that happens to end in `-rose-` (`prose-`).
  { name: "rose-", pattern: /(?<![a-z])rose-/i },
  { name: "#e11d48", pattern: /#e11d48/i },
  { name: "#090a0f", pattern: /#090a0f/i },
] as const;

function retiredValuesIn(text: string): string[] {
  return RETIRED.filter(({ pattern }) => pattern.test(text)).map(({ name }) => name);
}

describe("palette policy", () => {
  it("detects every retired value, so the policy cannot go blind", () => {
    expect(retiredValuesIn('className="bg-rose-500"')).toEqual(["rose-"]);
    expect(retiredValuesIn("--color-rose-600: #e11d48;")).toEqual(["rose-", "#e11d48"]);
    expect(retiredValuesIn("background: #090A0F;")).toEqual(["#090a0f"]);
    expect(retiredValuesIn('className="prose-lg"')).toEqual([]);
    expect(retiredValuesIn("--color-accent: var(--accent);")).toEqual([]);
  });

  it("keeps the retired rose palette out of src", () => {
    const files = listSourceFiles(SRC_DIR, /\.(ts|tsx|css)$/);
    expect(files.length).toBeGreaterThan(0);

    const offenders = files.flatMap((file) =>
      retiredValuesIn(readFileSync(file, "utf8")).map(
        (value) => `${toSrcRelative(file)}: ${value}`,
      ),
    );

    expect(offenders).toEqual([]);
  });
});
