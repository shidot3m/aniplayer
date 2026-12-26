import { plural } from "@/shared/lib/utils";
import type { GenreItem } from "@/shared/types";
import { Poster } from "@/shared/ui/poster";
import { useCatalogStore } from "../state/catalogStore";

interface GenreSelectorProps {
  onSelectGenre: (genre: GenreItem) => void;
}

/**
 * The genre tiles: the poster, the name and the Release count in night-cinema tone
 * steps. A tile opens its genre's Release list; the tiles fill the genres screen.
 */
export function GenreSelector({ onSelectGenre }: GenreSelectorProps) {
  const genres = useCatalogStore((state) => state.genres);

  const status = useCatalogStore((state) => state.genreStatus);
  const retry = useCatalogStore((state) => state.loadGenres);
  if (genres.length === 0) {
    return (
      <div className="flex h-24 items-center justify-center rounded-lg border border-dashed border-border bg-surface/40 text-xs text-muted-foreground">
        {status === "loading" || status === "idle" ? (
          <span role="status">Загружаем жанры…</span>
        ) : (
          <button
            type="button"
            className="cursor-pointer text-accent-soft hover:underline"
            onClick={retry}
          >
            {status === "error" ? "Не удалось загрузить жанры" : "Список жанров пуст"}. Повторить
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-3.5 max-[1101px]:grid-cols-[repeat(auto-fill,minmax(150px,1fr))]">
      {[...genres]
        .sort((a, b) => (b.total_releases ?? 0) - (a.total_releases ?? 0))
        .map((genre) => {
          return (
            <button
              key={genre.id}
              type="button"
              aria-label={`Жанр ${genre.name}`}
              onClick={() => onSelectGenre(genre)}
              className="group genre-tone relative aspect-[4/5] w-full cursor-pointer overflow-hidden rounded-[6px] border border-border text-left transition-colors duration-[var(--motion-hover)] hover:border-white/20 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-hidden"
            >
              <Poster
                source={genre.image}
                size="card"
                alt={genre.name}
                className="absolute inset-0"
              />
              <div className="absolute inset-0 bg-linear-to-t/srgb from-background via-background/40 to-transparent" />
              <div className="relative z-10 flex h-full flex-col justify-end p-3">
                <span className="block truncate text-sm font-semibold leading-tight text-foreground">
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
