import { describe, expect, it, vi } from "vitest";
import { ANIME4K_PRESETS } from "@/features/player";
import { DEFAULT_ANIME4K_PRESET } from "@/features/player/state/playerStoreDefaults";

// This case exists to reach the real package; every other test drives the stubbed boundary.
vi.unmock("@/features/player/renderer/anime4kRenderer");

async function loadRenderer() {
  return import("@/features/player/renderer/anime4kRenderer");
}

describe("Anime4K preset mapping", () => {
  it("covers the preset list in both directions", async () => {
    const { pipelinesCoverPresets } = await loadRenderer();

    expect(pipelinesCoverPresets()).toBe(true);
  });

  it("builds a distinct pipeline for every preset Settings offers", async () => {
    const { resolvePresetPipeline } = await loadRenderer();

    const pipelines = ANIME4K_PRESETS.map((preset) => resolvePresetPipeline(preset.id));

    expect(new Set(pipelines).size).toBe(ANIME4K_PRESETS.length);
  });

  it("answers a name the package does not ship with the default pipeline", async () => {
    const { resolvePresetPipeline } = await loadRenderer();

    for (const unknown of ["Mode Fast (APU)", "Mode C (HQ)", "Mode C+A (HQ)"]) {
      expect(resolvePresetPipeline(unknown), unknown).toBe(
        resolvePresetPipeline(DEFAULT_ANIME4K_PRESET),
      );
    }
  });
});
