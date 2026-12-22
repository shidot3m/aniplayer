import { cn, plural } from "@/shared/lib/utils";
import type { GenreItem } from "@/shared/types";
import { Poster } from "@/shared/ui/poster";
import { useCatalogStore } from "../state/catalogStore";

interface GenreSelectorProps {
  selectedGenre?: GenreItem | null;
  onSelectGenre: (genre: GenreItem) => void;
}

/**
 * The genre tiles: the poster, the name and the Release count in night-cinema tone
 * steps. Selection is a ring, not a second color; the tiles fill the genres screen.
 */
export function GenreSelector({ selectedGenre = null, onSelectGenre }: GenreSelectorProps) {
  const genres = useCatalogStore((state) => state.genres);

  if (genres.length === 0) {
    return (
      <div className="flex h-24 items-center justify-center rounded-lg border border-dashed border-border bg-surface/40 text-xs text-muted-foreground">
        Жанры появятся здесь, когда каталог ответит
      </div>
    );
  }

  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-3.5">
      {genres.map((genre) => {
        const isSelected = selectedGenre?.id === genre.id;
        return (
          <button
            key={genre.id}
            type="button"
            aria-label={`Жанр ${genre.name}`}
            aria-pressed={isSelected}
            onClick={() => onSelectGenre(genre)}
            className={cn(
              "group card-tone relative aspect-[4/5] w-full cursor-pointer overflow-hidden rounded-lg border text-left transition-colors duration-[var(--motion-hover)] focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-hidden",
              isSelected
                ? "border-accent ring-2 ring-accent/40"
                : "border-border hover:border-white/20",
            )}
          >
            <Poster
              source={genre.image}
              size="card"
              alt={genre.name}
              className="absolute inset-0"
            />
            <div className="absolute inset-0 bg-linear-to-t/srgb from-background via-background/40 to-transparent" />
            <div className="relative z-10 flex h-full flex-col justify-end p-3">
              <span
                className={cn(
                  "block truncate text-sm font-semibold leading-tight",
                  isSelected ? "text-accent-soft" : "text-foreground",
                )}
              >
                {genre.name}
              </span>
              {genre.total_releases != null && (
                <span className="mt-1 block text-[11px] text-muted-foreground">
                  {genre.total_releases}{" "}
                  {plural(genre.total_releases, ["релиз", "релиза", "релизов"])}
                </span>
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
}
