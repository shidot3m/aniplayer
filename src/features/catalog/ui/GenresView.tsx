import type { GenreItem } from "@/shared/types";
import { GenreSelector } from "./GenreSelector";

interface GenresViewProps {
  selectedGenre?: GenreItem | null;
  onSelectGenre: (genre: GenreItem) => void;
}

/** The genre grid screen: every catalog category as a poster tile with its count. */
export function GenresView({ selectedGenre, onSelectGenre }: GenresViewProps) {
  return (
    <div className="mx-auto max-w-7xl px-6 py-6 pb-20">
      <div className="mb-6">
        <h1 className="text-lg font-semibold tracking-tight text-foreground">Жанры</h1>
        <p className="mt-1 text-xs text-muted-foreground">
          Каталог категорий и тематических подборок
        </p>
      </div>

      <GenreSelector selectedGenre={selectedGenre} onSelectGenre={onSelectGenre} />
    </div>
  );
}
