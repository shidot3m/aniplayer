import type { GenreItem } from "@/shared/types";
import { GenreSelector } from "./GenreSelector";

interface GenresViewProps {
  onSelectGenre: (genre: GenreItem) => void;
}

/** The genre grid screen: every catalog category as a poster tile with its count. */
export function GenresView({ onSelectGenre }: GenresViewProps) {
  return (
    <div className="screen-main">
      <div className="mb-6">
        <h1 className="screen-heading">Жанры</h1>
        <p className="screen-caption">Каталог категорий и тематических подборок</p>
      </div>

      <GenreSelector onSelectGenre={onSelectGenre} />
    </div>
  );
}
