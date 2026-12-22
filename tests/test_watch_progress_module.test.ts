import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  areAllEpisodesWatched,
  followingWatchTarget,
  historyEntryFor,
  historyIsCompleted,
  nextWatchTarget,
  resumePositionOf,
  watchedEpisodeIds,
  watchedEpisodeIdsByRelease,
} from "@/shared/lib/watchProgress";
import type { EpisodeItem, HistoryItem } from "@/shared/types";
import { listSourceFiles, toSrcRelative } from "./helpers/srcTree";

const releaseId = 42;

function episode(id: string, ordinal: number, duration?: number): EpisodeItem {
  return { id, ordinal, duration };
}

const episodes = [episode("ep-1", 1, 1440), episode("ep-2", 2, 1440), episode("ep-3", 3, 1440)];

function entry(overrides: Partial<HistoryItem> = {}): HistoryItem {
  return {
    release_id: releaseId,
    episode_id: "ep-1",
    episode_ordinal: 1,
    last_position: 0,
    duration: 1440,
    is_completed: false,
    ...overrides,
  };
}

describe("History completion", () => {
  it("trusts the stored flag or the one completion threshold", () => {
    expect(historyIsCompleted(entry({ is_completed: true, last_position: 0 }))).toBe(true);
    expect(historyIsCompleted(entry({ last_position: 1440 * 0.9 }))).toBe(true);
    expect(historyIsCompleted(entry({ last_position: 1440 * 0.9 - 1 }))).toBe(false);
    expect(historyIsCompleted(entry({ last_position: 500, duration: 0 }))).toBe(false);
  });
});

describe("Watched-ness of a Release", () => {
  it("counts an Episode watched only for its own release", () => {
    const history = [
      entry({ release_id: releaseId, episode_id: "ep-1", is_completed: true }),
      entry({ release_id: 7, episode_id: "ep-2", is_completed: true }),
    ];

    expect([...watchedEpisodeIds(history, releaseId)]).toEqual(["ep-1"]);
    expect(watchedEpisodeIds(history, releaseId).has("ep-2")).toBe(false);
    expect(watchedEpisodeIds(history, 7).has("ep-2")).toBe(true);
    expect([...watchedEpisodeIdsByRelease(history).keys()].sort((a, b) => a - b)).toEqual([
      7,
      releaseId,
    ]);
  });

  it("treats an entry past the threshold as watched even when its flag says otherwise", () => {
    const history = [entry({ episode_id: "ep-1", last_position: 1440, is_completed: false })];
    expect(watchedEpisodeIds(history, releaseId).has("ep-1")).toBe(true);
  });

  it("resumes an Episode only from its unfinished entry", () => {
    const history = [entry({ episode_id: "ep-2", episode_ordinal: 2, last_position: 300 })];

    expect(resumePositionOf(history, releaseId, "ep-2")).toBe(300);
    expect(resumePositionOf(history, releaseId, "ep-1")).toBe(0);
    expect(
      resumePositionOf(
        [entry({ episode_id: "ep-2", last_position: 1440, is_completed: true })],
        releaseId,
        "ep-2",
      ),
    ).toBe(0);
  });

  it("finds one Episode's entry only inside its own Release", () => {
    const history = [
      entry({ release_id: 7, episode_id: "ep-1" }),
      entry({ release_id: releaseId, episode_id: "ep-1", last_position: 60 }),
    ];

    expect(historyEntryFor(history, releaseId, "ep-1")?.last_position).toBe(60);
    expect(historyEntryFor(history, releaseId, "ep-2")).toBeUndefined();
  });

  it("is watched only when every Episode is, and never for an empty Release", () => {
    const all = [
      entry({ episode_id: "ep-1", is_completed: true }),
      entry({ episode_id: "ep-2", is_completed: true }),
      entry({ episode_id: "ep-3", is_completed: true }),
    ];
    expect(areAllEpisodesWatched(episodes, all, releaseId)).toBe(true);
    expect(areAllEpisodesWatched(episodes, all.slice(0, 2), releaseId)).toBe(false);
    expect(areAllEpisodesWatched([], [], releaseId)).toBe(false);
  });
});

describe("The next Episode of a Release", () => {
  it("starts a fresh Release at its first Episode", () => {
    expect(nextWatchTarget(episodes, [], releaseId)).toEqual({
      episode: episodes[0],
      startPosition: 0,
      duration: 1440,
      intent: "start",
    });
  });

  it("resumes an Episode in the middle at its saved position", () => {
    const history = [entry({ episode_id: "ep-2", episode_ordinal: 2, last_position: 300 })];

    expect(nextWatchTarget(episodes, history, releaseId)).toEqual({
      episode: episodes[1],
      startPosition: 300,
      duration: 1440,
      intent: "resume",
    });
  });

  it("moves a finished Episode to the next unwatched one", () => {
    const history = [entry({ episode_id: "ep-1", is_completed: true })];

    expect(nextWatchTarget(episodes, history, releaseId)).toEqual({
      episode: episodes[1],
      startPosition: 0,
      duration: 1440,
      intent: "next",
    });
  });

  it("follows the most recent entry instead of an older unfinished one", () => {
    const history = [
      entry({ episode_id: "ep-2", episode_ordinal: 2, last_position: 1440, is_completed: true }),
      entry({ episode_id: "ep-1", episode_ordinal: 1, last_position: 300 }),
    ];

    expect(nextWatchTarget(episodes, history, releaseId)).toEqual({
      episode: episodes[2],
      startPosition: 0,
      duration: 1440,
      intent: "next",
    });
  });

  it("continues to an Episode at its own unfinished position", () => {
    const history = [
      entry({ episode_id: "ep-1", is_completed: true }),
      entry({ episode_id: "ep-2", episode_ordinal: 2, last_position: 300 }),
    ];

    expect(nextWatchTarget(episodes, history, releaseId)).toEqual({
      episode: episodes[1],
      startPosition: 300,
      duration: 1440,
      intent: "next",
    });
  });

  it("rewatches from the first Episode when every Episode is watched", () => {
    const history = [
      entry({ episode_id: "ep-3", episode_ordinal: 3, is_completed: true }),
      entry({ episode_id: "ep-2", episode_ordinal: 2, is_completed: true }),
      entry({ episode_id: "ep-1", is_completed: true }),
    ];

    expect(nextWatchTarget(episodes, history, releaseId)).toEqual({
      episode: episodes[0],
      startPosition: 0,
      duration: 1440,
      intent: "rewatch",
    });
  });

  it("ignores another Release's History and an in-progress entry with no Episode", () => {
    const history = [
      entry({ release_id: 7, episode_id: "ep-3", is_completed: true }),
      entry({ episode_id: "deleted", episode_ordinal: 99, last_position: 120 }),
    ];

    expect(nextWatchTarget(episodes, history, releaseId)).toEqual({
      episode: episodes[0],
      startPosition: 0,
      duration: 1440,
      intent: "start",
    });
  });
});

describe("The Episode following one that ended", () => {
  it("goes to the next Episode by Ordinal", () => {
    expect(followingWatchTarget(episodes, [], releaseId, "ep-1")).toEqual({
      episode: episodes[1],
      startPosition: 0,
      duration: 1440,
      intent: "next",
    });
  });

  it("skips Episodes already watched", () => {
    const history = [entry({ episode_id: "ep-2", episode_ordinal: 2, is_completed: true })];

    expect(followingWatchTarget(episodes, history, releaseId, "ep-1")?.episode).toEqual(
      episodes[2],
    );
  });

  it("resumes the following Episode where it was left", () => {
    const history = [entry({ episode_id: "ep-2", episode_ordinal: 2, last_position: 300 })];

    expect(followingWatchTarget(episodes, history, releaseId, "ep-1")).toEqual({
      episode: episodes[1],
      startPosition: 300,
      duration: 1440,
      intent: "next",
    });
  });

  it("stays on the immediate next Episode when the rest is watched too", () => {
    const history = [
      entry({ episode_id: "ep-2", episode_ordinal: 2, is_completed: true }),
      entry({ episode_id: "ep-3", episode_ordinal: 3, is_completed: true }),
    ];

    expect(followingWatchTarget(episodes, history, releaseId, "ep-1")?.episode).toEqual(
      episodes[1],
    );
  });

  it("has nothing after the last Episode or an unknown one", () => {
    expect(followingWatchTarget(episodes, [], releaseId, "ep-3")).toBeNull();
    expect(followingWatchTarget(episodes, [], releaseId, "missing")).toBeNull();
  });
});

describe("Watched-ness lives only in its module", () => {
  it("no other source file reads the completion flag or the threshold rule", () => {
    const flagAllowed = new Set([
      "shared/lib/watchProgress.ts",
      "shared/lib/episode.ts",
      "shared/types/index.ts",
    ]);
    const thresholdAllowed = new Set(["shared/lib/watchProgress.ts", "shared/lib/episode.ts"]);
    const offenders = (pattern: RegExp, allowed: Set<string>) =>
      listSourceFiles()
        .filter((file) => !allowed.has(toSrcRelative(file)))
        .filter((file) => pattern.test(readFileSync(file, "utf8")))
        .map(toSrcRelative);

    const flagOffenders = offenders(/\bis_completed\b/, flagAllowed);
    const thresholdOffenders = offenders(/\bisCompleted\(/, thresholdAllowed);
    expect(flagOffenders, flagOffenders.join("\n")).toEqual([]);
    expect(thresholdOffenders, thresholdOffenders.join("\n")).toEqual([]);
  });
});
