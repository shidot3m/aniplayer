import { useEffect, useMemo } from "react";
import { useCatalogStore } from "@/features/catalog";
import { usePlayerStore } from "@/features/player";
import type { HistoryItem, Release } from "@/shared/types";
import { ContinueWatchingCard } from "./ContinueWatchingCard";
import { buildContinueWatchingItems } from "./continueWatchingItems";

interface ContinueWatchingProps {
  onSelectRelease: (release: Release) => void;
}

/**
 * The Continue Watching strip on the home screen: one card per Release with Watch
 * progress, newest first. A card opens its Release; its play control resumes the Next
 * Episode. The strip states its emptiness instead of disappearing, so the home screen
 * keeps the same sections whether or not anything has been watched.
 */
export function ContinueWatching({ onSelectRelease }: ContinueWatchingProps) {
  const { history, cachedReleases, latestReleases, fetchReleaseDetails } = useCatalogStore();
  const { playEpisode } = usePlayerStore();

  const releaseHistoryMap = useMemo(() => {
    const map = new Map<number, HistoryItem[]>();
    for (const item of history || []) {
      const list = map.get(item.release_id) || [];
      list.push(item);
      map.set(item.release_id, list);
    }
    return map;
  }, [history]);

  useEffect(() => {
    for (const releaseId of releaseHistoryMap.keys()) {
      if (!cachedReleases[releaseId] && !latestReleases.find((item) => item.id === releaseId)) {
        fetchReleaseDetails(releaseId);
      }
    }
  }, [releaseHistoryMap, cachedReleases, latestReleases, fetchReleaseDetails]);

  const carouselItems = useMemo(
    () => buildContinueWatchingItems(releaseHistoryMap, cachedReleases, latestReleases),
    [releaseHistoryMap, cachedReleases, latestReleases],
  );

  return (
    <section className="mt-9">
      <div className="mb-4 flex items-baseline justify-between">
        <h2 className="text-[15px] font-semibold tracking-tight text-foreground">
          Продолжить просмотр
        </h2>
        {carouselItems.length > 0 && (
          <span className="text-[11px] text-faint">{carouselItems.length}</span>
        )}
      </div>

      {carouselItems.length > 0 ? (
        <div className="poster-grid">
          {carouselItems.map((item) => (
            <ContinueWatchingCard
              key={`${item.releaseId}-${item.episodeOrdinal}`}
              item={item}
              onSelectRelease={onSelectRelease}
              onPlayEpisode={playEpisode}
            />
          ))}
        </div>
      ) : (
        <div className="flex h-24 items-center justify-center rounded-lg border border-dashed border-border bg-surface/40 text-xs text-muted-foreground">
          Начните смотреть, и релиз появится здесь с прогрессом
        </div>
      )}
    </section>
  );
}
