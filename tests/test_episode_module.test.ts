import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  COMPLETION_THRESHOLD,
  DEFAULT_EPISODE_DURATION,
  effectiveDuration,
  episodeSourceOf,
  getAvailableQualities,
  hasEpisodeSource,
  historyEntryOf,
  isCompleted,
  offlineOf,
  pickEpisodeSource,
  qualityOf,
  resolveEpisodeQuality,
  watchedHistoryEntryOf,
} from "@/shared/lib/episode";
import type { DownloadedEpisodeMeta, EpisodeItem } from "@/shared/types";
import { listSourceFiles, toSrcRelative } from "./helpers/srcTree";

function episode(overrides: Partial<EpisodeItem> = {}): EpisodeItem {
  return { id: "ep-1", ordinal: 1, ...overrides };
}

function downloaded(overrides: Partial<DownloadedEpisodeMeta> = {}): DownloadedEpisodeMeta {
  return {
    episode_id: "ep-1",
    release_id: 42,
    episode_ordinal: 1,
    file_path: "downloads/42/1/index.m3u8",
    file_size: 1024,
    quality: "1080p",
    download_status: "COMPLETED",
    ...overrides,
  };
}

describe("Episode duration", () => {
  it("defaults to a 24-minute episode only when no real duration exists", () => {
    expect(DEFAULT_EPISODE_DURATION).toBe(24 * 60);
    expect(effectiveDuration(undefined)).toBe(DEFAULT_EPISODE_DURATION);
    expect(effectiveDuration(null)).toBe(DEFAULT_EPISODE_DURATION);
    expect(effectiveDuration(0)).toBe(DEFAULT_EPISODE_DURATION);
    expect(effectiveDuration(-5)).toBe(DEFAULT_EPISODE_DURATION);
    expect(effectiveDuration(1500)).toBe(1500);
  });
});

describe("Episode completion", () => {
  it("finishes an episode at the one threshold share of its duration", () => {
    expect(COMPLETION_THRESHOLD).toBe(0.9);
    expect(isCompleted(1440 * 0.9, 1440)).toBe(true);
    expect(isCompleted(1440 * 0.9 - 1, 1440)).toBe(false);
    expect(isCompleted(1440, 1440)).toBe(true);
    expect(isCompleted(720, 1440)).toBe(false);
  });

  it("never finishes an episode whose duration is unknown", () => {
    expect(isCompleted(0, 0)).toBe(false);
    expect(isCompleted(500, 0)).toBe(false);
  });
});

describe("History entry", () => {
  it("records a rounded position and the effective duration with its completion", () => {
    expect(historyEntryOf(42, episode({ ordinal: 3, duration: 1440 }), 720.4)).toEqual({
      release_id: 42,
      episode_id: "ep-1",
      episode_ordinal: 3,
      last_position: 720,
      duration: 1440,
      is_completed: false,
    });
    expect(historyEntryOf(42, episode(), 1300, 1440)).toMatchObject({
      last_position: 1300,
      duration: 1440,
      is_completed: true,
    });
  });

  it("falls back to the Episode duration, then to the default", () => {
    expect(historyEntryOf(42, episode({ duration: 1000 }), 10).duration).toBe(1000);
    expect(historyEntryOf(42, episode(), 10).duration).toBe(DEFAULT_EPISODE_DURATION);
  });

  it("treats an explicit zero duration as unknown instead of dropping a known Episode duration", () => {
    expect(historyEntryOf(42, episode({ duration: 1000 }), 10, 0).duration).toBe(1000);
  });

  it("marks an episode watched by hand over its whole duration", () => {
    expect(watchedHistoryEntryOf(42, episode({ ordinal: 2, duration: 1440 }), true)).toEqual({
      release_id: 42,
      episode_id: "ep-1",
      episode_ordinal: 2,
      last_position: 1440,
      duration: 1440,
      is_completed: true,
    });
    expect(watchedHistoryEntryOf(42, episode(), false)).toMatchObject({
      last_position: 0,
      duration: DEFAULT_EPISODE_DURATION,
      is_completed: false,
    });
  });
});

describe("Episode Quality and source", () => {
  it("lists only the tiers the Episode exposes, best first", () => {
    expect(getAvailableQualities(episode({ hls_720: "720", hls_480: "480" }))).toEqual([
      "720p",
      "480p",
    ]);
    expect(getAvailableQualities(episode({ hls_1080: "1080" }))).toEqual(["1080p"]);
    expect(getAvailableQualities(null)).toEqual(["1080p", "720p", "480p"]);
  });

  it("keeps the preferred Quality when present and clamps to the best otherwise", () => {
    const ep = episode({ hls_720: "720", hls_480: "480" });
    expect(resolveEpisodeQuality(ep, "720p")).toBe("720p");
    expect(resolveEpisodeQuality(ep, "1080p")).toBe("720p");
  });

  it("picks the exact tier, falls back to the best stream, and answers empty without one", () => {
    const ep = episode({ hls_1080: "1080", hls_720: "720" });
    expect(pickEpisodeSource(ep, "1080p")).toBe("1080");
    expect(pickEpisodeSource(ep, "480p")).toBe("1080");
    expect(pickEpisodeSource(episode({ hls_720: "720" }), "1080p")).toBe("720");
    expect(pickEpisodeSource(episode(), "1080p")).toBe("");
  });

  it("tells whether an Episode has any playable stream", () => {
    expect(hasEpisodeSource(episode({ hls_480: "480" }))).toBe(true);
    expect(hasEpisodeSource(episode())).toBe(false);
  });

  it("resolves a source together with the Quality it really is", () => {
    expect(episodeSourceOf(episode({ hls_720: "720" }), "1080p")).toEqual({
      quality: "720p",
      url: "720",
    });
    expect(episodeSourceOf(episode({ hls_1080: "1080" }), "720p")).toEqual({
      quality: "1080p",
      url: "1080",
    });
  });

  it("reads a stored quality string, defaulting an unknown one to the neutral tier", () => {
    expect(qualityOf("1080p")).toBe("1080p");
    expect(qualityOf("480p")).toBe("480p");
    expect(qualityOf("")).toBe("720p");
    expect(qualityOf("ultra")).toBe("720p");
  });
});

describe("Offline Episode projection", () => {
  it("files the Offline playlist under the downloaded Quality, never as three tiers", () => {
    const projected = offlineOf(downloaded({ quality: "720p" }));
    expect(projected).toEqual({
      id: "ep-1",
      ordinal: 1,
      hls_720: "downloads/42/1/index.m3u8",
      opening: { start: undefined, stop: undefined },
      ending: { start: undefined, stop: undefined },
    });
    expect(projected.hls_1080).toBeUndefined();
    expect(projected.hls_480).toBeUndefined();
  });

  it("files a legacy Quality string under the neutral tier", () => {
    expect(offlineOf(downloaded({ quality: "ultra" })).hls_720).toBe("downloads/42/1/index.m3u8");
  });

  it("keeps the Skip timecodes and leaves the duration to the media element", () => {
    const projected = offlineOf(
      downloaded({ opening_start: 23, opening_stop: 113, ending_start: 800, ending_stop: 890 }),
    );
    expect(projected.opening).toEqual({ start: 23, stop: 113 });
    expect(projected.ending).toEqual({ start: 800, stop: 890 });
    expect(projected.duration).toBeUndefined();
    expect(projected.hls_1080).toBe("downloads/42/1/index.m3u8");
  });
});

describe("Episode default duration lives only in its module", () => {
  it("no other source file spells the 24-minute default", () => {
    const offenders = listSourceFiles()
      .filter((file) => toSrcRelative(file) !== "shared/lib/episode.ts")
      .filter((file) => /\b1440\b/.test(readFileSync(file, "utf8")))
      .map(toSrcRelative);
    expect(offenders, offenders.join("\n")).toEqual([]);
  });
});
