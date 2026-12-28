import { create } from "zustand";
import { historyEntryOf, watchedHistoryEntryOf } from "@/shared/lib/episode";
import { call, inTauri } from "@/shared/lib/ipc";
import type {
  BookmarkCategory,
  BookmarkItem,
  EpisodeItem,
  GenreItem,
  HistoryItem,
  Release,
  ScheduleWeekEntry,
} from "@/shared/types";
import { catalogApi } from "../api/catalogApi";
import {
  deleteBrowserBookmark,
  getBrowserBookmarks,
  getInitialCachedReleases,
  groupBookmarks,
  INITIAL_BOOKMARKS,
  saveCachedReleases,
  upsertBrowserBookmark,
} from "./catalogCache";
import { fetchGenrePage, invalidateGenreRequests } from "./genreApi";

function hiddenReleases(): number[] {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem("aniplayer_hidden_continue") ?? "[]");
    return Array.isArray(ids) ? ids.filter(Number.isInteger) : [];
  } catch {
    return [];
  }
}

/** Bookmarks live in SQLite inside Tauri and in browser storage otherwise: one branch per direction. */
async function readBookmarks(): Promise<BookmarkItem[]> {
  if (inTauri()) return call<BookmarkItem[]>("db_get_bookmarks", { category: null });
  return typeof window === "undefined" ? [] : getBrowserBookmarks();
}

async function writeBookmark(item: BookmarkItem): Promise<void> {
  if (inTauri()) await call("db_save_bookmark", { item });
  else if (typeof window !== "undefined") upsertBrowserBookmark(item);
}

async function deleteBookmark(releaseId: number): Promise<void> {
  if (inTauri()) await call("db_delete_bookmark", { releaseId });
  else if (typeof window !== "undefined") deleteBrowserBookmark(releaseId);
}

/** Every search supersedes the previous one; a slower older answer is dropped. */
let searchSeq = 0;

interface CatalogState {
  selectedRelease: Release | null;
  selectedGenre: GenreItem | null;
  genreReleases: Release[];
  genrePage: number;
  genreTotalPages: number;
  isLoadingGenre: boolean;
  searchQuery: string;
  searchResults: Release[];
  /** The query the visible results belong to; the field may already hold a newer one. */
  searchResultsQuery: string;
  latestReleases: Release[];
  scheduleWeek: ScheduleWeekEntry[];
  genres: GenreItem[];
  genreStatus: "idle" | "loading" | "ready" | "error";
  history: HistoryItem[];
  hiddenContinue: number[];
  setContinueHidden: (id: number, hidden: boolean) => void;
  cachedReleases: Record<number, Release>;
  bookmarks: Record<BookmarkCategory, BookmarkItem[]>;
  isSearching: boolean;
  isLoading: boolean;

  // Actions
  setSelectedRelease: (release: Release | null) => void;
  selectReleaseWithDetails: (release: Release) => Promise<void>;
  selectGenre: (genre: GenreItem | null) => Promise<void>;
  loadGenrePage: (page: number) => Promise<void>;
  setSearchQuery: (query: string) => void;
  performSearch: (query: string) => Promise<void>;
  loadInitialData: () => Promise<void>;
  loadScheduleWeek: () => Promise<void>;
  loadGenres: () => Promise<void>;
  fetchAllBookmarks: () => Promise<void>;
  cacheReleases: (releases: Release[]) => void;
  fetchReleaseDetails: (
    releaseId: number,
    options?: { requireCovers: boolean },
  ) => Promise<Release | null>;
  saveWatchProgress: (
    release: Release,
    episode: EpisodeItem,
    position: number,
    duration: number,
  ) => Promise<void>;
  setBookmark: (releaseId: number, category: BookmarkCategory, release: Release) => Promise<void>;
  removeBookmark: (releaseId: number) => Promise<void>;
  setEpisodeWatched: (
    releaseId: number,
    episode: EpisodeItem,
    isCompleted: boolean,
  ) => Promise<void>;
}

export const useCatalogStore = create<CatalogState>((set, get) => ({
  selectedRelease: null,
  selectedGenre: null,
  genreReleases: [],
  genrePage: 1,
  genreTotalPages: 1,
  isLoadingGenre: false,
  searchQuery: "",
  searchResults: [],
  searchResultsQuery: "",
  latestReleases: [],
  scheduleWeek: [],
  genres: [],
  genreStatus: "idle",
  history: [],
  hiddenContinue: hiddenReleases(),
  setContinueHidden: (id, hidden) => {
    const ids = new Set(get().hiddenContinue);
    if (hidden) ids.add(id);
    else ids.delete(id);
    const hiddenContinue = [...ids];
    set({ hiddenContinue });
    try {
      localStorage.setItem("aniplayer_hidden_continue", JSON.stringify(hiddenContinue));
    } catch (error) {
      console.error("Could not save Continue Watching visibility", error);
    }
  },
  cachedReleases: getInitialCachedReleases(),
  bookmarks: INITIAL_BOOKMARKS,
  isSearching: false,
  isLoading: false,

  setSelectedRelease: (release) => set({ selectedRelease: release }),
  setSearchQuery: (query) => set({ searchQuery: query }),

  selectGenre: async (genre: GenreItem | null) => {
    if (!genre) {
      invalidateGenreRequests();
      set({
        selectedGenre: null,
        genreReleases: [],
        genrePage: 1,
        genreTotalPages: 1,
        isLoadingGenre: false,
      });
      return;
    }
    set({
      selectedGenre: genre,
      genreReleases: [],
      genrePage: 1,
      genreTotalPages: 1,
    });
    await get().loadGenrePage(1);
  },

  loadGenrePage: async (page: number) => {
    const genre = get().selectedGenre;
    if (!genre) return;

    const previousPage = get().genrePage;
    set({ genrePage: page, isLoadingGenre: true });

    const outcome = await fetchGenrePage(genre.id, page);
    if (outcome.status === "stale") return;
    if (outcome.status === "failed") {
      console.error("Failed to load genre releases:", outcome.error);
      set({ genrePage: previousPage, isLoadingGenre: false });
      return;
    }
    set({
      genreReleases: outcome.page.releases,
      genrePage: Math.max(1, outcome.page.pagination.current_page),
      genreTotalPages: Math.max(1, outcome.page.pagination.total_pages),
      isLoadingGenre: false,
    });
  },

  selectReleaseWithDetails: async (release: Release) => {
    set({ selectedRelease: release, isLoading: true });
    try {
      const fullRelease = await catalogApi.getRelease(String(release.id));
      set({ selectedRelease: fullRelease, isLoading: false });
    } catch (e) {
      console.error("Failed to load release details:", e);
      set({ isLoading: false });
    }
  },

  loadGenres: async () => {
    if (get().genreStatus === "loading") return;
    set({ genreStatus: "loading" });
    try {
      set({ genres: await catalogApi.getGenres(), genreStatus: "ready" });
    } catch (e) {
      set({ genreStatus: "error" });
      console.error("Failed to load genres:", e);
    }
  },

  loadScheduleWeek: async () => {
    try {
      set({ scheduleWeek: await catalogApi.scheduleWeek() });
    } catch (e) {
      console.warn("Failed to load the week schedule:", e);
    }
  },

  performSearch: async (query: string) => {
    const trimmed = query.trim();
    searchSeq += 1;
    const requestId = searchSeq;

    if (!trimmed) {
      set({ searchResults: [], searchResultsQuery: "", isSearching: false });
      return;
    }
    set({ isSearching: true });
    try {
      const results = await catalogApi.searchReleases(trimmed);
      if (requestId === searchSeq) {
        set({ searchResults: results, searchResultsQuery: trimmed, isSearching: false });
      }
    } catch (e) {
      if (requestId === searchSeq) {
        console.error("Search failed:", e);
        set({ searchResults: [], searchResultsQuery: trimmed, isSearching: false });
      }
    }
  },

  cacheReleases: (releases: Release[]) => {
    if (!releases || releases.length === 0) return;
    set((state) => {
      const updated = { ...state.cachedReleases };
      for (const r of releases) {
        if (r?.id) {
          updated[r.id] = { ...updated[r.id], ...r };
        }
      }
      saveCachedReleases(updated);
      return { cachedReleases: updated };
    });
  },

  fetchReleaseDetails: async (releaseId, options): Promise<Release | null> => {
    const cached = get().cachedReleases[releaseId];
    if (
      cached?.episodes?.length &&
      (!options?.requireCovers || cached.background_covers !== undefined)
    ) {
      return cached;
    }

    try {
      const fullRelease = await catalogApi.getRelease(String(releaseId));
      get().cacheReleases([fullRelease]);
      return fullRelease;
    } catch (e) {
      console.error("Failed to fetch release details for id", releaseId, e);
    }
    return cached || null;
  },

  saveWatchProgress: async (
    release: Release,
    episode: EpisodeItem,
    position: number,
    duration: number,
  ) => {
    const item = historyEntryOf(release.id, episode, position, duration);
    if (get().hiddenContinue.includes(release.id)) get().setContinueHidden(release.id, false);

    get().cacheReleases([release]);

    set((state) => {
      const existing = state.history.filter(
        (h) => !(h.release_id === release.id && h.episode_id === episode.id),
      );
      return { history: [item, ...existing] };
    });

    try {
      if (inTauri()) await call("db_save_history", { item });
    } catch (e) {
      console.error("Failed to update watch progress:", e);
    }
  },

  fetchAllBookmarks: async () => {
    try {
      const { grouped, releases } = groupBookmarks(await readBookmarks());
      if (releases.length > 0) {
        get().cacheReleases(releases);
      }
      set({ bookmarks: grouped });
    } catch (e) {
      console.error("Failed to load bookmarks:", e);
    }
  },

  loadInitialData: async () => {
    set({ isLoading: true });
    try {
      const genresReady = get().loadGenres();
      let latest: Release[] = [];
      let historyItems: HistoryItem[] = [];

      try {
        latest = await catalogApi.getLatestReleases(24);
      } catch (e) {
        console.warn("Failed to load latest releases:", e);
      }
      if (inTauri()) {
        historyItems = await call<HistoryItem[]>("db_get_all_history").catch(() => []);
      }

      if (latest.length > 0) {
        get().cacheReleases(latest);
      }

      set({
        latestReleases: latest,
        history: historyItems,
        isLoading: false,
      });
      await Promise.all([get().fetchAllBookmarks(), genresReady, get().loadScheduleWeek()]);

      // Asynchronously fetch release details for recent history items whose cached entry
      // is only a preview (the latest/grid endpoints do not include Episodes).
      for (const h of historyItems.slice(0, 10)) {
        if (!get().cachedReleases[h.release_id]?.episodes?.length) {
          get().fetchReleaseDetails(h.release_id);
        }
      }
    } catch (e) {
      console.error("Failed to load initial data:", e);
      set({ isLoading: false });
    }
  },

  setBookmark: async (releaseId, category, release) => {
    const item: BookmarkItem = {
      release_id: releaseId,
      category,
      release_data_json: JSON.stringify(release),
    };
    try {
      await writeBookmark(item);
      await get().fetchAllBookmarks();
    } catch (e) {
      console.error("Failed to save bookmark:", e);
    }
  },

  removeBookmark: async (releaseId) => {
    try {
      await deleteBookmark(releaseId);
      await get().fetchAllBookmarks();
    } catch (e) {
      console.error("Failed to remove bookmark:", e);
    }
  },

  setEpisodeWatched: async (releaseId, episode, isCompleted) => {
    const item = watchedHistoryEntryOf(releaseId, episode, isCompleted);

    // Optimistically update store history immediately
    set((state) => {
      const existing = state.history.filter(
        (h) => !(h.release_id === releaseId && h.episode_id === episode.id),
      );
      return { history: [item, ...existing] };
    });

    try {
      if (inTauri()) {
        await call("db_save_history", { item });
        const historyItems = await call<HistoryItem[]>("db_get_all_history").catch(() => []);
        set({ history: historyItems });
      }
    } catch (e) {
      console.error("Failed to update history:", e);
    }
  },
}));
