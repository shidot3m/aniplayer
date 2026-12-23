import { Search as SearchIcon } from "lucide-react";
import { plural } from "@/shared/lib/utils";
import type { Release } from "@/shared/types";
import { useCatalogStore } from "../state/catalogStore";
import { AnimeCard } from "./AnimeCard";

interface SearchViewProps {
  onSelectRelease: (release: Release) => void;
}

/**
 * The search screen: the results of the Header query through the Catalog gateway.
 * It is the only screen that renders search results, so the home grid stays the
 * catalog's latest Releases whatever is typed.
 */
export function SearchView({ onSelectRelease }: SearchViewProps) {
  const { searchResults, searchResultsQuery, isSearching } = useCatalogStore();
  const hasResults = searchResults.length > 0;

  const caption = isSearching
    ? "Ищем по каталогу…"
    : hasResults
      ? `${searchResults.length} ${plural(searchResults.length, ["релиз", "релиза", "релизов"])} по запросу «${searchResultsQuery}»`
      : searchResultsQuery
        ? `Ничего не нашлось по запросу «${searchResultsQuery}»`
        : "Название релиза, жанр или студия";

  return (
    <div className="mx-auto max-w-7xl px-6 py-6 pb-20">
      <div className="mb-6">
        <h1 className="text-lg font-semibold tracking-tight text-foreground">Поиск</h1>
        <p className="mt-1 text-xs text-muted-foreground">{caption}</p>
      </div>

      {isSearching && !hasResults ? (
        <div className="flex min-h-[240px] items-center justify-center text-xs text-muted-foreground">
          Ищем по каталогу…
        </div>
      ) : hasResults ? (
        <div className="poster-grid">
          {searchResults.map((release) => (
            <AnimeCard
              key={release.id}
              release={release}
              onClick={() => onSelectRelease(release)}
            />
          ))}
        </div>
      ) : (
        <div className="flex min-h-[240px] flex-col items-center justify-center rounded-lg border border-dashed border-border bg-surface/40 p-8 text-center">
          <SearchIcon className="mb-3 h-8 w-8 text-faint" aria-hidden="true" />
          <p className="text-xs text-muted-foreground">
            {searchResultsQuery ? "Ничего не нашлось" : "Начните вводить запрос"}
          </p>
        </div>
      )}
    </div>
  );
}
