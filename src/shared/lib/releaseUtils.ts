import type { BookmarkCategory, BookmarkItem, HistoryItem, Release } from "../types";
import { areAllEpisodesWatched } from "./watchProgress";

export const CATEGORY_NAMES: Record<BookmarkCategory, string> = {
  WATCHING: "Смотрю",
  PLANNED: "В планах",
  POSTPONED: "Отложено",
  ABANDONED: "Брошено",
  NOT_INTERESTED: "Не интересно",
  FAVORITES: "Любимое",
  WATCHED: "Просмотрено",
};

/** Every Bookmark category in menu order, typed once from the name map. */
export const BOOKMARK_CATEGORIES = Object.keys(CATEGORY_NAMES) as BookmarkCategory[];

export function findBookmarkCategory(
  bookmarks: Record<BookmarkCategory, BookmarkItem[]>,
  releaseId: number,
): BookmarkCategory | null {
  for (const [category, items] of Object.entries(bookmarks)) {
    if (items.some((bookmark) => bookmark.release_id === releaseId)) {
      return category as BookmarkCategory;
    }
  }
  return null;
}

export function isReleaseWatched(
  release: Release,
  history: HistoryItem[],
  currentCategory: BookmarkCategory | null,
): boolean {
  return (
    currentCategory === "WATCHED" ||
    areAllEpisodesWatched(release.episodes || [], history, release.id)
  );
}
