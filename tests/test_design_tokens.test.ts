import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const REPO_ROOT = resolve(import.meta.dirname, "..");

function read(file: string): string {
  return readFileSync(join(REPO_ROOT, file), "utf8");
}

describe("night-cinema foundation", () => {
  const css = read("src/index.css");

  it("registers the runtime accent so its 600 ms transition interpolates", () => {
    expect(css).toMatch(/@property\s+--accent\s*\{/);
    expect(css).toMatch(/@property\s+--accent-soft\s*\{/);
    expect(css).toMatch(/--accent 600ms/);
    expect(css).toMatch(/--accent-soft 600ms/);
  });

  it("keeps the legacy rose palette beside the semantic layer", () => {
    expect(css).toContain("--color-rose-600: #e11d48;");
    expect(css).toContain("--color-primary: var(--accent);");
  });

  it("ships the glass material and the motion charter tokens", () => {
    expect(css).toMatch(/@utility glass\s*\{/);
    expect(css).toContain("--ease-out-strong: cubic-bezier(0.23, 1, 0.32, 1);");
    expect(css).toContain("--ease-drawer: cubic-bezier(0.32, 0.72, 0, 1);");
    expect(css).toContain("--motion-indicator: 260ms;");
  });

  it("paints the heart field once from one static asset, under the content", () => {
    expect(existsSync(join(REPO_ROOT, "public/hearts.svg"))).toBe(true);
    expect(css).toMatch(/mask: url\("\/hearts.svg"\) center top \/ cover no-repeat;/);
    expect(css).toMatch(/\.heart-field::before\s*\{[^}]*z-index: -1;/s);
  });
});
