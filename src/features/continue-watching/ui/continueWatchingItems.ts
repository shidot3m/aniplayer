import { nextWatchTarget } from "@/shared/lib/watchProgress";
import type { EpisodeItem, HistoryItem, Release } from "@/shared/types";

export interface ContinueWatchingCardItem {
  releaseId: number;
  release: Release | null;
  targetEpisode: EpisodeItem | null;
  episodeOrdinal: number;
  isNextEpisode: boolean;
  lastPosition: number;
  duration: number;
  progressPercent: number;
  updatedAt: string;
}

/**
 * The Episodes to decide from: the Release's own list, or the History's projection
 * while the details are still loading, so a known entry is not dropped.
 */
function episodesFor(release: Release | null, items: HistoryItem[]): EpisodeItem[] {
  if (release?.episodes?.length) return release.episodes;
  return items.map((item) => ({
    id: item.episode_id,
    ordinal: item.episode_ordinal,
    duration: item.duration,
  }));
}

/**
 * The home carousel: one card per Release that has History, resuming the unfinished
 * Episode or offering the next unwatched one. The duration is the stored or the
 * catalog one, never a default; a fully watched Release leaves the list.
 */
export function buildContinueWatchingItems(
  releaseHistoryMap: Map<number, HistoryItem[]>,
  cachedReleases: Record<number, Release>,
  latestReleases: Release[],
): ContinueWatchingCardItem[] {
  const result: ContinueWatchingCardItem[] = [];

  for (const [releaseId, items] of releaseHistoryMap.entries()) {
    const release =
      cachedReleases[releaseId] || latestReleases.find((item) => item.id === releaseId) || null;
    const target = nextWatchTarget(episodesFor(release, items), items, releaseId);
    if (!target || target.intent === "start" || target.intent === "rewatch") continue;

    const position = target.startPosition;

    result.push({
      releaseId,
      release,
      targetEpisode: target.episode,
      episodeOrdinal: target.episode.ordinal,
      isNextEpisode: target.intent === "next",
      lastPosition: position,
      duration: target.duration,
      progressPercent:
        target.duration > 0 ? Math.min(100, Math.round((position / target.duration) * 100)) : 0,
      updatedAt: items[0]?.updated_at || "",
    });
  }

  return result.sort((a, b) => {
    const dateA = new Date(a.updatedAt).getTime() || 0;
    const dateB = new Date(b.updatedAt).getTime() || 0;
    return dateB - dateA;
  });
}
