import { useEffect, useMemo } from "react";
import { useCatalogStore } from "@/features/catalog";
import { usePlayerStore } from "@/features/player";
import { findBookmarkCategory } from "@/shared/lib/releaseUtils";
import { useShellStore } from "@/shared/lib/shell";
import type { HistoryItem, Release } from "@/shared/types";
import { ContinueWatchingCard } from "./ContinueWatchingCard";
import { buildContinueWatchingItems } from "./continueWatchingItems";

interface ContinueWatchingProps {
  onSelectRelease: (release: Release) => void;
}

/**
 * The Continue Watching strip on the home screen: one card per Release with Watch
 * progress, newest first. The title opens its Release; the poster resumes the Next
 * Episode. Without history, the catalog occupies the first row.
 */
export function ContinueWatching({ onSelectRelease }: ContinueWatchingProps) {
  const {
    history,
    bookmarks,
    hiddenContinue,
    cachedReleases,
    latestReleases,
    fetchReleaseDetails,
  } = useCatalogStore();
  const { playEpisode } = usePlayerStore();

  const releaseHistoryMap = useMemo(() => {
    const map = new Map<number, HistoryItem[]>();
    const hidden = new Set(hiddenContinue);
    for (const item of history || []) {
      if (hidden.has(item.release_id)) continue;
      const category = findBookmarkCategory(bookmarks, item.release_id);
      if (category && category !== "WATCHING") continue;
      const list = map.get(item.release_id) || [];
      list.push(item);
      map.set(item.release_id, list);
    }
    return map;
  }, [history, bookmarks, hiddenContinue]);

  useEffect(() => {
    for (const releaseId of releaseHistoryMap.keys()) {
      // A latest/grid preview has no Episodes; only a cached detail with Episodes can
      // offer the real Next Episode for a release the viewer has history in.
      if (!cachedReleases[releaseId]?.episodes?.length) {
        fetchReleaseDetails(releaseId);
      }
    }
  }, [releaseHistoryMap, cachedReleases, fetchReleaseDetails]);

  const carouselItems = useMemo(
    () => buildContinueWatchingItems(releaseHistoryMap, cachedReleases, latestReleases),
    [releaseHistoryMap, cachedReleases, latestReleases],
  );

  if (!carouselItems.length) return null;

  return (
    <section className="mt-9">
      <div className="mb-4 flex items-baseline justify-between">
        <h2 className="text-[15px] font-semibold tracking-tight text-foreground">
          Продолжить просмотр
        </h2>
        <button
          type="button"
          className="text-xs text-muted-foreground hover:text-foreground"
          onClick={() => useShellStore.getState().showScreen("bookmarks")}
        >
          Все закладки
        </button>
      </div>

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
    </section>
  );
}
