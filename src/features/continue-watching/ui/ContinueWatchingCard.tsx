import { Play } from "lucide-react";
import { useCatalogStore } from "@/features/catalog";
import { findBookmarkCategory } from "@/shared/lib/releaseUtils";
import { formatTime } from "@/shared/lib/utils";
import type { EpisodeItem, Release } from "@/shared/types";
import { PosterOverlay } from "@/shared/ui/poster-overlay";
import type { ContinueWatchingCardItem } from "./continueWatchingItems";

interface ContinueWatchingCardProps {
  item: ContinueWatchingCardItem;
  onSelectRelease: (release: Release) => void;
  onPlayEpisode: (release: Release, episode: EpisodeItem, startPos: number) => void;
}

/**
 * One Continue Watching card: the Release poster with its Bookmark plate and quick
 * action, the episode and progress under it, and an explicit play control. The poster
 * opens the Release; only the play control starts playback, so neither the quick
 * Bookmark nor opening the card can start an Episode by accident.
 */
export function ContinueWatchingCard({
  item,
  onSelectRelease,
  onPlayEpisode,
}: ContinueWatchingCardProps) {
  const { bookmarks, setBookmark, removeBookmark } = useCatalogStore();
  const { release, targetEpisode } = item;
  const title = release?.name?.main || `Аниме #${item.releaseId}`;
  const currentCategory = release ? findBookmarkCategory(bookmarks, release.id) : null;

  const openRelease = () => {
    if (release) onSelectRelease(release);
  };

  const play = () => {
    if (release && targetEpisode) onPlayEpisode(release, targetEpisode, item.lastPosition);
    else openRelease();
  };

  return (
    <div className="group card-tone min-w-0">
      <PosterOverlay
        source={release}
        alt={title}
        status={{ label: `Серия ${item.episodeOrdinal}`, tone: "accent" }}
        facts={release?.type?.description ?? undefined}
        bookmark={
          release
            ? {
                currentCategory,
                onSelect: (category) => setBookmark(release.id, category, release),
                onRemove: () => removeBookmark(release.id),
              }
            : undefined
        }
        className="aspect-[2/3]"
      >
        <button
          type="button"
          aria-label={`Открыть ${title}`}
          onClick={openRelease}
          className="absolute inset-0 z-0 cursor-pointer focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-hidden"
        />
      </PosterOverlay>

      <p className="mt-2 truncate text-xs leading-snug text-foreground" title={title}>
        {title}
      </p>
      <div className="mt-1 flex items-center justify-between text-[11px] text-muted-foreground">
        <span className="tabular-nums">
          {item.isNextEpisode ? "Следующая серия" : `${item.progressPercent}%`}
        </span>
        <span className="tabular-nums">
          {item.isNextEpisode
            ? ""
            : item.duration > 0
              ? `${formatTime(item.lastPosition)} / ${formatTime(item.duration)}`
              : formatTime(item.lastPosition)}
        </span>
      </div>
      {!item.isNextEpisode && (
        <div className="mt-2 h-0.5 w-full overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-linear-to-r/srgb from-accent to-accent-soft"
            style={{ width: `${item.progressPercent}%` }}
          />
        </div>
      )}

      <div className="mt-2">
        <button
          type="button"
          onClick={play}
          className="flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-muted-foreground transition-colors duration-[var(--motion-hover)] hover:text-foreground focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-hidden"
        >
          <Play className="h-3 w-3 fill-current" aria-hidden="true" />
          <span>{item.isNextEpisode ? "Начать серию" : "Продолжить"}</span>
        </button>
      </div>
    </div>
  );
}
