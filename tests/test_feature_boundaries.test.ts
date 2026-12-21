import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { listSourceFiles, SRC_DIR, toSrcRelative } from "./helpers/srcTree";

const FEATURES_DIR = join(SRC_DIR, "features");

function featureOf(absolutePath: string): string | null {
  const parts = toSrcRelative(absolutePath).split("/");
  return parts[0] === "features" ? (parts[1] ?? null) : null;
}

// Every quoted specifier that can pull in a module: static import/export
// "from", bare side-effect imports, and dynamic import()/require().
const SPECIFIER =
  /(?:\bfrom\s*|\bimport\s*|\brequire\s*\()\s*["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)/g;

function specsOf(file: string): string[] {
  const specs: string[] = [];
  for (const match of readFileSync(file, "utf8").matchAll(SPECIFIER)) {
    specs.push(match[1] ?? match[2]);
  }
  return specs;
}

function featureTarget(
  spec: string,
  fromFile: string,
): { feature: string; subpath: string } | null {
  let normalized: string | null = null;
  if (spec.startsWith("@/features/")) normalized = spec.slice("@/".length);
  else if (spec.startsWith(".")) normalized = toSrcRelative(resolve(dirname(fromFile), spec));
  if (!normalized?.startsWith("features/")) return null;
  const parts = normalized.slice("features/".length).split("/");
  const feature = parts[0];
  if (!feature || !existsSync(join(FEATURES_DIR, feature))) return null;
  return { feature, subpath: parts.slice(1).join("/") };
}

describe("feature boundaries", () => {
  const violations: string[] = [];

  for (const file of listSourceFiles(FEATURES_DIR)) {
    const owner = featureOf(file);
    if (!owner) continue;
    for (const spec of specsOf(file)) {
      const target = featureTarget(spec, file);
      if (!target || target.feature === owner) continue;
      const isPublicSurface = target.subpath === "";
      if (!isPublicSurface) {
        violations.push(`${file.slice(SRC_DIR.length + 1)} imports ${spec}`);
      }
    }
  }

  it("features import other features only through their index", () => {
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("code outside features reaches them only through their index", () => {
    const violations: string[] = [];
    for (const file of listSourceFiles(SRC_DIR).filter((f) => !featureOf(f))) {
      for (const spec of specsOf(file)) {
        const target = featureTarget(spec, file);
        if (!target || target.subpath === "") continue;
        violations.push(`${toSrcRelative(file)} imports ${spec}`);
      }
    }
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("every feature exposes an index barrel", () => {
    const missing = readdirSync(FEATURES_DIR)
      .filter((name) => statSync(join(FEATURES_DIR, name)).isDirectory())
      .filter((name) => !existsSync(join(FEATURES_DIR, name, "index.ts")))
      .join(", ");
    expect(missing).toBe("");
  });

  it("migrated features leave no stray files outside src/features", () => {
    const strays = ["store", "components", "hooks", "App.tsx"].filter((p) =>
      existsSync(join(SRC_DIR, p)),
    );
    expect(strays, strays.join(", ")).toEqual([]);
  });

  it("application shell lives in src/app as the composition root", () => {
    expect(existsSync(join(SRC_DIR, "app", "App.tsx"))).toBe(true);
    expect(existsSync(join(SRC_DIR, "app", "Header.tsx"))).toBe(true);
  });
});
