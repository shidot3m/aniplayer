import { FolderHeart, Search } from "lucide-react";
import { useState } from "react";
import { AnimeCard, useCatalogStore } from "@/features/catalog";
import { BOOKMARK_CATEGORIES, CATEGORY_NAMES } from "@/shared/lib/releaseUtils";
import { useShellStore } from "@/shared/lib/shell";
import { plural } from "@/shared/lib/utils";
import type { BookmarkCategory, Release } from "@/shared/types";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/shared/ui/tabs";
import { useBookmarksViewStore } from "../state/bookmarksViewStore";

interface BookmarksViewProps {
  onSelectRelease: (release: Release) => void;
}

/**
 * The Bookmarks screen: one tab per Bookmark category with its count, the poster
 * grid of the selected category and the category's empty state. The selection is
 * view state in `useBookmarksViewStore`, so it survives leaving the screen, and
 * the shared Tabs draw it with the sliding indicator; the cards are the same
 * AnimeCard as the catalog, so a bookmark can be opened, moved or removed in place.
 */
export function BookmarksView({ onSelectRelease }: BookmarksViewProps) {
  const { bookmarks } = useCatalogStore();
  const { showScreen } = useShellStore();
  const { activeCategory, setActiveCategory } = useBookmarksViewStore();
  const [query, setQuery] = useState("");

  const currentList = bookmarks[activeCategory] || [];
  const totalBookmarks = BOOKMARK_CATEGORIES.reduce(
    (sum, category) => sum + (bookmarks[category]?.length ?? 0),
    0,
  );

  // Parse release objects from bookmark JSON
  const parsedReleases: Release[] = currentList
    .map((b) => {
      try {
        return JSON.parse(b.release_data_json) as Release;
      } catch (_e) {
        return null;
      }
    })
    .filter((r): r is Release => r !== null);

  // Filter by search query within bookmarks
  const filteredReleases = query.trim()
    ? parsedReleases.filter((r) => {
        const q = query.toLowerCase();
        return (
          r.name.main.toLowerCase().includes(q) ||
          r.name.english?.toLowerCase().includes(q) ||
          r.name.alternative?.toLowerCase().includes(q)
        );
      })
    : parsedReleases;

  const isFiltering = query.trim().length > 0;
  const isCategoryEmpty = currentList.length === 0;

  return (
    <div className="mx-auto max-w-7xl px-6 py-6 pb-20">
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-foreground">Закладки</h1>
          <p className="mt-1 text-xs text-muted-foreground">
            {totalBookmarks} {plural(totalBookmarks, ["релиз", "релиза", "релизов"])} в{" "}
            {BOOKMARK_CATEGORIES.length} категориях
          </p>
        </div>

        <div className="relative w-full sm:w-64">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint"
            aria-hidden="true"
          />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Фильтр по названию…"
            aria-label="Фильтр закладок по названию"
            className="h-9 pl-9 text-xs"
          />
        </div>
      </div>

      <Tabs
        value={activeCategory}
        onValueChange={(value) => setActiveCategory(value as BookmarkCategory)}
      >
        <TabsList className="mb-6 gap-x-5">
          {BOOKMARK_CATEGORIES.map((category) => {
            const count = bookmarks[category]?.length ?? 0;
            const isSelected = activeCategory === category;

            return (
              <TabsTrigger key={category} value={category} className="gap-1.5 px-1 pb-2.5 pt-1">
                <span>{CATEGORY_NAMES[category]}</span>
                <span
                  className={`text-[10px] tabular-nums ${
                    isSelected ? "text-accent-soft" : "text-muted-foreground"
                  }`}
                >
                  {count}
                </span>
              </TabsTrigger>
            );
          })}
        </TabsList>
      </Tabs>

      {filteredReleases.length > 0 ? (
        <div className="poster-grid">
          {filteredReleases.map((release) => (
            <AnimeCard
              key={release.id}
              release={release}
              onClick={() => onSelectRelease(release)}
            />
          ))}
        </div>
      ) : (
        <div className="flex min-h-[280px] flex-col items-center justify-center rounded-lg border border-dashed border-border bg-surface/40 p-8 text-center">
          <FolderHeart className="mb-3 h-8 w-8 text-faint" aria-hidden="true" />
          <h2 className="text-sm font-medium text-foreground">
            {isCategoryEmpty
              ? `В категории «${CATEGORY_NAMES[activeCategory]}» пока пусто`
              : `По фильтру «${query.trim()}» ничего не нашлось`}
          </h2>
          <p className="mt-1 max-w-sm text-xs text-muted-foreground">
            {isFiltering && !isCategoryEmpty
              ? "Попробуйте другой запрос или очистите фильтр."
              : "Добавляйте интересные тайтлы в закладки из каталога, чтобы быстро возвращаться к просмотру."}
          </p>
          {isCategoryEmpty && !isFiltering && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => showScreen("home")}
              className="mt-4"
            >
              Перейти в каталог
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
