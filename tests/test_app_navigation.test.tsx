import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "@/app/App";
import { useCatalogStore } from "@/features/catalog";
import { useShellStore } from "@/shared/lib/shell";

vi.mock("@/features/catalog/api/catalogApi", () => ({
  catalogApi: {
    getLatestReleases: vi.fn(async () => []),
    getRelease: vi.fn(async () => {
      throw new Error("release details are not part of this navigation test");
    }),
    getGenres: vi.fn(async () => []),
    getGenreReleasesPage: vi.fn(async () => ({
      releases: [],
      pagination: { total: 0, count: 0, per_page: 30, current_page: 1, total_pages: 1 },
    })),
    getReleaseFranchises: vi.fn(async () => []),
    searchReleases: vi.fn(async () => []),
    scheduleWeek: vi.fn(async () => []),
  },
}));

beforeEach(() => {
  // jsdom does not implement scrolling; GenreView scrolls its header into view on mount.
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  useShellStore.setState({ activeScreen: "home", previousScreen: "home" });
  useCatalogStore.setState({
    selectedGenre: null,
    selectedRelease: null,
    genres: [],
    latestReleases: [],
    scheduleWeek: [],
    history: [],
    searchQuery: "",
    searchResults: [],
  });
});

describe("App navigation", () => {
  it("opens the genre screen on selection and returns home on back", () => {
    render(<App />);
    act(() => useCatalogStore.setState({ genres: [{ id: 1, name: "Экшн" }] }));

    fireEvent.click(screen.getByRole("button", { name: "Жанр Экшн" }));
    expect(useShellStore.getState().activeScreen).toBe("genre");

    fireEvent.click(screen.getAllByRole("button", { name: /В каталог/ })[0]);
    expect(useShellStore.getState().activeScreen).toBe("home");
  });
});
