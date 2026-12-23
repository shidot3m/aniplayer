import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "@/app/App";
import { catalogApi, useCatalogStore } from "@/features/catalog";
import { usePlayerStore } from "@/features/player";
import { useShellStore } from "@/shared/lib/shell";
import type { EpisodeItem, Release } from "@/shared/types";
import { installMediaElementStub, resetHlsStub } from "./helpers/playbackStubs";
import { closePlayerShell } from "./helpers/playerShell";

const tauri = vi.hoisted(() => ({ invoke: vi.fn() }));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => tauri.invoke(...(args as [])),
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(() => Promise.resolve(() => {})),
}));

vi.mock("@/features/catalog/api/catalogApi", () => ({
  catalogApi: {
    getLatestReleases: vi.fn(async () => []),
    getRelease: vi.fn(async () => null),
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

const episode: EpisodeItem = {
  id: "ep-1",
  ordinal: 1,
  name: "Серия 1",
  duration: 1440,
  hls_1080: "https://test/1.m3u8",
};

const release: Release = {
  id: 10,
  name: { main: "Тестовое аниме" },
  type: { value: "tv", description: "ТВ" },
  year: 2026,
  episodes_total: 1,
  poster: { src: "/poster.jpg" },
  episodes: [episode],
};

async function openPlayer() {
  act(() => {
    usePlayerStore.setState({
      isPlayerOpen: true,
      isPlaying: true,
      currentRelease: release,
      currentEpisode: episode,
    });
  });
  await screen.findByTestId("player-back-btn");
}

describe("returning from the player", () => {
  beforeEach(() => {
    resetHlsStub();
    installMediaElementStub();
    tauri.invoke.mockReset();
    tauri.invoke.mockImplementation(async () => null);
    vi.mocked(catalogApi.getRelease).mockResolvedValue(release);
    closePlayerShell();
    useShellStore.setState({ activeScreen: "home", previousScreen: "home" });
    useCatalogStore.setState({
      history: [],
      selectedRelease: null,
      selectedGenre: null,
      latestReleases: [],
      genres: [],
    });
  });

  it.each(["home", "bookmarks", "downloads"] as const)(
    "the back arrow returns to the source screen: %s",
    async (target) => {
      act(() => useShellStore.setState({ activeScreen: target }));
      render(<App />);
      await openPlayer();

      await act(async () => {
        fireEvent.click(screen.getByTestId("player-back-btn"));
      });

      await waitFor(() => expect(usePlayerStore.getState().isPlayerOpen).toBe(false));
      expect(useShellStore.getState().activeScreen).toBe(target);
    },
  );

  it("the back arrow keeps the Release page when the player was opened from it", async () => {
    act(() => useShellStore.setState({ activeScreen: "details" }));
    render(<App />);
    await openPlayer();

    await act(async () => {
      fireEvent.click(screen.getByTestId("player-back-btn"));
    });

    await waitFor(() => expect(usePlayerStore.getState().isPlayerOpen).toBe(false));
    expect(useShellStore.getState().activeScreen).toBe("details");
  });

  it("«К релизу» still goes to the Release page", async () => {
    render(<App />);
    await openPlayer();

    await act(async () => {
      fireEvent.click(screen.getByTestId("player-to-anime-btn"));
    });

    await waitFor(() => expect(usePlayerStore.getState().isPlayerOpen).toBe(false));
    expect(useShellStore.getState().activeScreen).toBe("details");
  });
});
