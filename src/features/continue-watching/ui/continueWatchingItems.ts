import { effectiveDuration, isCompleted } from "@/shared/lib/episode";
import type { EpisodeItem, HistoryItem, Release } from "@/shared/types";

export interface ContinueWatchingCardItem {
  releaseId: number;
  release: Release | null;
  targetEpisode: EpisodeItem | null;
  episodeOrdinal: number;
  isCompleted: boolean;
  isNextEpisode: boolean;
  lastPosition: number;
  duration: number;
  progressPercent: number;
  updatedAt: string;
}

/** A stored entry counts as finished when it says so or when its position passes the one threshold. */
function entryIsCompleted(item: HistoryItem): boolean {
  return item.is_completed || isCompleted(item.last_position, item.duration);
}

export function buildContinueWatchingItems(
  releaseHistoryMap: Map<number, HistoryItem[]>,
  cachedReleases: Record<number, Release>,
  latestReleases: Release[],
): ContinueWatchingCardItem[] {
  const result: ContinueWatchingCardItem[] = [];

  for (const [releaseId, items] of releaseHistoryMap.entries()) {
    const release =
      cachedReleases[releaseId] || latestReleases.find((item) => item.id === releaseId) || null;
    const sortedEpisodes = [...(release?.episodes || [])].sort((a, b) => a.ordinal - b.ordinal);
    const completedEpisodeIds = new Set(
      items.filter(entryIsCompleted).map((item) => item.episode_id),
    );

    const inProgress = items.find((item) => !entryIsCompleted(item) && item.last_position > 0);
    if (inProgress) {
      const episode =
        sortedEpisodes.find(
          (item) =>
            item.id === inProgress.episode_id || item.ordinal === inProgress.episode_ordinal,
        ) || null;
      const duration = effectiveDuration(inProgress.duration || episode?.duration);
      const position = inProgress.last_position;
      result.push({
        releaseId,
        release,
        targetEpisode: episode,
        episodeOrdinal: inProgress.episode_ordinal,
        isCompleted: false,
        isNextEpisode: false,
        lastPosition: position,
        duration,
        progressPercent: duration > 0 ? Math.min(100, Math.round((position / duration) * 100)) : 0,
        updatedAt: inProgress.updated_at || "",
      });
      continue;
    }

    const lastCompleted = items.find(entryIsCompleted);
    if (!lastCompleted) continue;

    const nextEpisode =
      sortedEpisodes.find(
        (item) => item.ordinal > lastCompleted.episode_ordinal && !completedEpisodeIds.has(item.id),
      ) || sortedEpisodes.find((item) => !completedEpisodeIds.has(item.id));

    if (nextEpisode) {
      result.push({
        releaseId,
        release,
        targetEpisode: nextEpisode,
        episodeOrdinal: nextEpisode.ordinal,
        isCompleted: false,
        isNextEpisode: true,
        lastPosition: 0,
        duration: effectiveDuration(nextEpisode.duration),
        progressPercent: 0,
        updatedAt: lastCompleted.updated_at || "",
      });
    }
  }

  return result.sort((a, b) => {
    const dateA = new Date(a.updatedAt).getTime() || 0;
    const dateB = new Date(b.updatedAt).getTime() || 0;
    return dateB - dateA;
  });
}
