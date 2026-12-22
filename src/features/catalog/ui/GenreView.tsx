import { ArrowLeft, Film, Loader2 } from "lucide-react";
import { useCallback, useEffect, useRef } from "react";
import { cn, plural } from "@/shared/lib/utils";
import type { GenreItem, Release } from "@/shared/types";
import { Button } from "@/shared/ui/button";
import { useCatalogStore } from "../state/catalogStore";
import { AnimeCard } from "./AnimeCard";
import { GenrePagination } from "./GenrePagination";

interface GenreViewProps {
  genre: GenreItem;
  onSelectRelease: (release: Release) => void;
  onBack: () => void;
}

/** One genre's Release list in the night-cinema tone steps, paginated as before. */
export function GenreView({ genre, onSelectRelease, onBack }: GenreViewProps) {
  const {
    genreReleases,
    genrePage,
    genreTotalPages,
    isLoadingGenre,
    genres,
    selectGenre,
    loadGenrePage,
  } = useCatalogStore();

  const topRef = useRef<HTMLDivElement>(null);

  const scrollToTop = useCallback(() => {
    topRef.current?.scrollIntoView({ block: "start" });
  }, []);

  useEffect(() => {
    scrollToTop();
  }, [scrollToTop]);

  const totalPages = Math.max(1, genreTotalPages);

  const changePage = (page: number) => {
    if (page < 1 || page > totalPages || page === genrePage || isLoadingGenre) return;
    scrollToTop();
    loadGenrePage(page);
  };

  return (
    <div ref={topRef} className="mx-auto max-w-7xl px-6 py-6 pb-20">
      <button
        type="button"
        onClick={onBack}
        className="mb-5 inline-flex cursor-pointer items-center gap-1.5 rounded-sm text-xs text-muted-foreground transition-colors duration-[var(--motion-hover)] hover:text-foreground focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-hidden"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Все жанры
      </button>

      <div className="mb-6 border-b border-border pb-5">
        <h1 className="text-lg font-semibold tracking-tight text-foreground">{genre.name}</h1>
        <p className="mt-1 text-xs text-muted-foreground">
          {genre.total_releases != null
            ? `${genre.total_releases} ${plural(genre.total_releases, ["релиз", "релиза", "релизов"])} в каталоге`
            : "Все релизы выбранной категории"}
        </p>
      </div>

      {genres.length > 0 && (
        <div className="mb-8 flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none">
          {genres.map((item) => {
            const isCurrent = item.id === genre.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isCurrent ? "page" : undefined}
                onClick={() => {
                  scrollToTop();
                  selectGenre(item);
                }}
                className={cn(
                  "shrink-0 cursor-pointer rounded-md border px-3 py-1.5 text-xs transition-colors duration-[var(--motion-hover)] focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-hidden",
                  isCurrent
                    ? "border-white/20 bg-white/10 font-semibold text-foreground"
                    : "border-transparent text-muted-foreground hover:bg-white/5 hover:text-foreground",
                )}
              >
                {item.name}
              </button>
            );
          })}
        </div>
      )}

      {isLoadingGenre ? (
        <div className="flex h-64 flex-col items-center justify-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin text-accent" aria-hidden="true" />
          <p className="text-xs text-muted-foreground">Загрузка аниме жанра «{genre.name}»…</p>
        </div>
      ) : genreReleases.length > 0 ? (
        <div className="poster-grid">
          {genreReleases.map((release) => (
            <AnimeCard
              key={release.id}
              release={release}
              onClick={() => onSelectRelease(release)}
            />
          ))}
        </div>
      ) : (
        <div className="flex min-h-[300px] flex-col items-center justify-center rounded-lg border border-dashed border-border bg-surface/40 p-8 text-center">
          <Film className="mb-3 h-10 w-10 text-faint" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-foreground">
            В жанре «{genre.name}» пока нет доступных релизов
          </h2>
          <Button variant="secondary" size="sm" onClick={onBack} className="mt-4">
            Вернуться к жанрам
          </Button>
        </div>
      )}

      <GenrePagination
        currentPage={genrePage}
        totalPages={totalPages}
        disabled={isLoadingGenre}
        onPageChange={changePage}
      />
    </div>
  );
}
