import { Play, X } from "lucide-react";
import { useCatalogStore } from "@/features/catalog";
import { CATEGORY_NAMES, findBookmarkCategory } from "@/shared/lib/releaseUtils";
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
 * The poster resumes playback, the title opens the Release and the quick
 * Bookmark action stays independent of both.
 */
export function ContinueWatchingCard({
  item,
  onSelectRelease,
  onPlayEpisode,
}: ContinueWatchingCardProps) {
  const { bookmarks, setBookmark, removeBookmark, setContinueHidden } = useCatalogStore();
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
        status={{
          label: currentCategory ? CATEGORY_NAMES[currentCategory] : "Смотрю",
          tone: "accent",
        }}
        facts={[
          release?.type?.description,
          release?.episodes_total ? `${release.episodes_total} эп.` : null,
        ]
          .filter(Boolean)
          .join(" · ")}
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
          title="Убрать из продолжения просмотра"
          aria-label={`Убрать из продолжения просмотра: ${title}`}
          className="absolute left-2 top-9 z-10 grid size-[26px] cursor-pointer place-items-center rounded-full bg-black/75 text-white transition-opacity duration-180 hover:bg-black focus-visible:ring-2 focus-visible:ring-accent [@media(hover:hover)]:opacity-0 group-hover/poster:opacity-100 focus-visible:opacity-100"
          onClick={() => setContinueHidden(item.releaseId, true)}
        >
          <X className="size-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label={item.isNextEpisode ? "Начать серию" : "Продолжить"}
          onClick={play}
          className="absolute inset-0 z-0 grid cursor-pointer place-items-center focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-hidden"
        >
          <Play
            className="size-10 fill-current rounded-full bg-black/60 p-3 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"
            aria-hidden="true"
          />
        </button>
      </PosterOverlay>

      <button
        type="button"
        aria-label={`Открыть ${title}`}
        onClick={openRelease}
        className="mt-2 block w-full cursor-pointer truncate text-left text-xs leading-snug text-foreground hover:underline"
        title={title}
      >
        {title}
      </button>
      <div className="mt-1 flex items-center justify-between text-[11px] text-muted-foreground">
        <span className="tabular-nums">
          <span>Серия {item.episodeOrdinal}</span>
          {!item.isNextEpisode && (
            <>
              {" "}
              · <span>{item.progressPercent}%</span>
            </>
          )}
        </span>
        <span className="sr-only">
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
    </div>
  );
}
