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
  const facts = release.type?.description ?? undefined;

  const status: PosterOverlayStatus | undefined = currentCategory
    ? { label: CATEGORY_NAMES[currentCategory], tone: "accent" }
    : isWatched
      ? { label: "Просмотрено", tone: "success" }
      : release.is_ongoing
        ? { label: "Онгоинг", tone: "neutral" }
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
      <p className="mt-2 line-clamp-2 text-xs leading-snug text-foreground" title={title}>
        {title}
      </p>
      <p className="mt-0.5 text-[11px] text-muted-foreground">
        {[release.year, episodes !== null ? `${episodes} эп.` : null].filter(Boolean).join(" · ")}
      </p>
    </div>
  );
}
