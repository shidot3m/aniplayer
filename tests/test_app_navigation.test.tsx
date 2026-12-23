import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "@/app/App";
import { catalogApi, useCatalogStore } from "@/features/catalog";
import { useShellStore } from "@/shared/lib/shell";
import type { Release } from "@/shared/types";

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

function release(id: number, title: string): Release {
  return { id, name: { main: title }, episodes: [] };
}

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
    searchResultsQuery: "",
  });
  vi.clearAllMocks();
});

describe("App navigation", () => {
  it("opens the genre grid, then a genre list, and returns to the grid", () => {
    render(<App />);
    act(() => useCatalogStore.setState({ genres: [{ id: 1, name: "Экшн" }] }));

    fireEvent.click(screen.getByRole("button", { name: "Жанры" }));
    expect(useShellStore.getState().activeScreen).toBe("genres");

    fireEvent.click(screen.getByRole("button", { name: "Жанр Экшн" }));
    expect(useShellStore.getState().activeScreen).toBe("genre");

    fireEvent.click(screen.getByRole("button", { name: "Все жанры" }));
    expect(useShellStore.getState().activeScreen).toBe("genres");
  });

  it("searches through the catalog gateway and shows the results only on the search screen", async () => {
    vi.mocked(catalogApi.searchReleases).mockResolvedValueOnce([release(7, "Наруто")]);
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "Поиск по каталогу" }));
    expect(useShellStore.getState().activeScreen).toBe("search");

    fireEvent.change(screen.getByLabelText("Поиск по каталогу"), {
      target: { value: "наруто" },
    });

    await waitFor(() => expect(screen.getByText("Наруто")).toBeDefined());
    expect(catalogApi.searchReleases).toHaveBeenCalledWith("наруто");

    fireEvent.click(screen.getByRole("button", { name: "Каталог" }));
    expect(screen.queryByText("Наруто")).toBeNull();
  });
});
