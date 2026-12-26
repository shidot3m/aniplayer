import { CATEGORY_NAMES, findBookmarkCategory, isReleaseWatched } from "@/shared/lib/releaseUtils";
import type { Release } from "@/shared/types";
import { PosterOverlay, type PosterOverlayStatus } from "@/shared/ui/poster-overlay";
import { useCatalogStore } from "../state/catalogStore";

interface AnimeCardProps {
  release: Release;
  onClick: () => void;
}

/**
 * A Release in the night-cinema grid: the shared Poster overlay with the Bookmark
 * status, the content facts and the quick Bookmark action, and the title under it.
 * The whole poster opens the Release; the Bookmark trigger sits above that target,
 * so saving a Release never opens it.
 */
export function AnimeCard({ release, onClick }: AnimeCardProps) {
  const { bookmarks, history, setBookmark, removeBookmark } = useCatalogStore();

  const currentCategory = findBookmarkCategory(bookmarks, release.id);
  const isWatched = isReleaseWatched(release, history, currentCategory);
  const title = release.name.main;

  const episodes = release.episodes_total ?? release.episodes?.length ?? null;
  const facts = [release.type?.description, episodes ? `${episodes} эп.` : null]
    .filter(Boolean)
    .join(" · ");

  const status: PosterOverlayStatus | undefined = currentCategory
    ? { label: CATEGORY_NAMES[currentCategory], tone: "accent" }
    : isWatched
      ? { label: "Просмотрено", tone: "success" }
      : undefined;

  return (
    <div className="group card-tone min-w-0">
      <PosterOverlay
        source={release}
        alt={title}
        status={status}
        facts={facts}
        bookmark={{
          currentCategory,
          onSelect: (category) => setBookmark(release.id, category, release),
          onRemove: () => removeBookmark(release.id),
        }}
        className="aspect-[2/3]"
      >
        <button
          type="button"
          aria-label={`Открыть ${title}`}
          onClick={onClick}
          className="absolute inset-0 z-0 cursor-pointer focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-hidden"
        />
      </PosterOverlay>
      <button
        type="button"
        onClick={onClick}
        className="mt-[9px] line-clamp-2 w-full cursor-pointer text-left text-[12.5px] leading-[1.35] text-foreground"
        title={title}
      >
        {title}
      </button>
      <p className="mt-[3px] text-[11px] text-muted-foreground">
        {[release.type?.description, release.year].filter(Boolean).join(" · ")}
      </p>
    </div>
  );
}
