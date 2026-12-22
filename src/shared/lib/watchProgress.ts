import type { EpisodeItem, HistoryItem } from "../types";
import { isCompleted } from "./episode";

/**
 * Whether a stored History entry is finished: its flag says so, or its position
 * crossed the one completion threshold. Continue Watching, the release page and
 * the cards all read watched-ness through this rule.
 */
export function historyIsCompleted(
  entry: Pick<HistoryItem, "is_completed" | "last_position" | "duration">,
): boolean {
  return entry.is_completed || isCompleted(entry.last_position, entry.duration);
}

/** The Episode ids of every Release that count as watched, in one pass over History. */
export function watchedEpisodeIdsByRelease(
  history: readonly HistoryItem[],
): Map<number, Set<string>> {
  const byRelease = new Map<number, Set<string>>();
  for (const item of history) {
    if (!historyIsCompleted(item)) continue;
    const ids = byRelease.get(item.release_id) ?? new Set<string>();
    ids.add(item.episode_id);
    byRelease.set(item.release_id, ids);
  }
  return byRelease;
}

/** The Episode ids of one Release that count as watched. */
export function watchedEpisodeIds(history: readonly HistoryItem[], releaseId: number): Set<string> {
  return watchedEpisodeIdsByRelease(history).get(releaseId) ?? new Set();
}

/** The History entry of one Episode of one Release; the Release id always takes part. */
export function historyEntryFor(
  history: readonly HistoryItem[],
  releaseId: number,
  episodeId: string,
): HistoryItem | undefined {
  return history.find((item) => item.release_id === releaseId && item.episode_id === episodeId);
}

/** Where an Episode of a Release resumes: its unfinished saved position, or 0. */
export function resumePositionOf(
  history: readonly HistoryItem[],
  releaseId: number,
  episodeId: string,
): number {
  return resumeEntryOf(history, releaseId, episodeId)?.last_position ?? 0;
}

/** The unfinished, non-zero entry of an Episode, if it has one. */
function resumeEntryOf(
  history: readonly HistoryItem[],
  releaseId: number,
  episodeId: string,
): HistoryItem | undefined {
  const entry = historyEntryFor(history, releaseId, episodeId);
  return entry && !historyIsCompleted(entry) && entry.last_position > 0 ? entry : undefined;
}

/** Whether every Episode of a Release is watched; an Episode-less Release is never watched. */
export function areAllEpisodesWatched(
  episodes: readonly EpisodeItem[],
  history: readonly HistoryItem[],
  releaseId: number,
): boolean {
  if (episodes.length === 0) return false;
  const watched = watchedEpisodeIds(history, releaseId);
  return episodes.every((episode) => watched.has(episode.id));
}

/** What pressing play should do: start a fresh Release, resume, go on, or rewatch. */
export type WatchIntent = "start" | "resume" | "next" | "rewatch";

/** The Episode to play, where to start it, and the real duration known for it. */
export interface WatchTarget {
  episode: EpisodeItem;
  /** The resume position for an unfinished Episode; otherwise 0. */
  startPosition: number;
  /** The stored or the Episode's duration; 0 when neither knows one. Never a default. */
  duration: number;
  intent: WatchIntent;
}

function sortedEpisodes(episodes: readonly EpisodeItem[]): EpisodeItem[] {
  return [...episodes].sort((a, b) => a.ordinal - b.ordinal);
}

/** The stored duration when it is real, else the Episode's; never a default. */
function realDuration(stored: number | undefined, episode: EpisodeItem): number {
  return stored && stored > 0 ? stored : (episode.duration ?? 0);
}

/** The Episode a History entry names, by id and then by Ordinal. */
function episodeOf(episodes: readonly EpisodeItem[], entry: HistoryItem): EpisodeItem | undefined {
  return (
    episodes.find((episode) => episode.id === entry.episode_id) ??
    episodes.find((episode) => episode.ordinal === entry.episode_ordinal)
  );
}

/**
 * The Episode to watch next in a Release: the unfinished one at its saved position,
 * the one after the last watched, or the first when everything has been watched.
 * The release card and Continue Watching both read this.
 */
export function nextWatchTarget(
  episodes: readonly EpisodeItem[],
  history: readonly HistoryItem[],
  releaseId: number,
): WatchTarget | null {
  const sorted = sortedEpisodes(episodes);
  if (sorted.length === 0) return null;

  const entries = history.filter((item) => item.release_id === releaseId);

  // The most recent entry wins: finishing an Episode after leaving an older one
  // half-watched must not send the viewer back.
  const latest = entries[0];
  if (latest && !historyIsCompleted(latest) && latest.last_position > 0) {
    const episode = episodeOf(sorted, latest);
    if (episode) {
      return {
        episode,
        startPosition: latest.last_position,
        duration: realDuration(latest.duration, episode),
        intent: "resume",
      };
    }
  }

  const watched = watchedEpisodeIds(history, releaseId);
  if (watched.size === 0) {
    return {
      episode: sorted[0],
      startPosition: 0,
      duration: sorted[0].duration ?? 0,
      intent: "start",
    };
  }

  const latestCompleted = entries.find(historyIsCompleted);
  const next =
    (latestCompleted
      ? sorted.find(
          (episode) =>
            episode.ordinal > latestCompleted.episode_ordinal && !watched.has(episode.id),
        )
      : undefined) ?? sorted.find((episode) => !watched.has(episode.id));

  if (!next) {
    return {
      episode: sorted[0],
      startPosition: 0,
      duration: sorted[0].duration ?? 0,
      intent: "rewatch",
    };
  }

  const resume = resumeEntryOf(history, releaseId, next.id);
  return {
    episode: next,
    startPosition: resume?.last_position ?? 0,
    duration: realDuration(resume?.duration, next),
    intent: "next",
  };
}

/**
 * The Episode to play after `episodeId` ends: the next unwatched one by Ordinal,
 * the immediate next when everything is watched, and nothing at the end or for an
 * unknown Episode. The player's advance and its next controls both read this.
 */
export function followingWatchTarget(
  episodes: readonly EpisodeItem[],
  history: readonly HistoryItem[],
  releaseId: number,
  episodeId: string,
): WatchTarget | null {
  const sorted = sortedEpisodes(episodes);
  const index = sorted.findIndex((episode) => episode.id === episodeId);
  if (index < 0) return null;

  const candidates = sorted.slice(index + 1);
  if (candidates.length === 0) return null;

  const watched = watchedEpisodeIds(history, releaseId);
  const next = candidates.find((episode) => !watched.has(episode.id)) ?? candidates[0];
  const resume = resumeEntryOf(history, releaseId, next.id);
  return {
    episode: next,
    startPosition: resume?.last_position ?? 0,
    duration: realDuration(resume?.duration, next),
    intent: "next",
  };
}
