import { create } from "zustand";
import type { BookmarkCategory } from "@/shared/types";

interface BookmarksViewState {
  activeCategory: BookmarkCategory;
  setActiveCategory: (category: BookmarkCategory) => void;
}

/**
 * The selected Bookmark category is view state, not catalog data: it lives
 * beside the Bookmarks screen so leaving it and coming back keeps the tab.
 */
export const useBookmarksViewStore = create<BookmarksViewState>((set) => ({
  activeCategory: "WATCHING",
  setActiveCategory: (activeCategory) => set({ activeCategory }),
}));
