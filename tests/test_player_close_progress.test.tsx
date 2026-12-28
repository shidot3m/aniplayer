import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "@/app/App";
import { catalogApi, useCatalogStore } from "@/features/catalog";
import { usePlayerStore } from "@/features/player";
import { nextWatchTarget } from "@/shared/lib/watchProgress";
import type { EpisodeItem, Release, ReleasePreview } from "@/shared/types";
import {
  activeSession,
  installMediaElementStub,
  resetHlsStub,
  setMediaDuration,
} from "./helpers/playbackStubs";
import { closePlayerShell } from "./helpers/playerShell";

const tauri = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => tauri.invoke(...(args as [])),
}));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(() => Promise.resolve(() => {})) }));

vi.mock("@/features/catalog/api/catalogApi", () => ({
  catalogApi: {
    getLatestReleases: vi.fn(),
    getRelease: vi.fn(),
    getGenres: vi.fn(async () => []),
    getGenreReleasesPage: vi.fn(),
    getReleaseFranchises: vi.fn(async () => []),
    searchReleases: vi.fn(async () => []),
    scheduleWeek: vi.fn(async () => []),
  },
}));

const ep1: EpisodeItem = {
  id: "ep-1",
  ordinal: 1,
  name: "Серия 1",
  duration: 1540,
  hls_1080: "https://x/1.m3u8",
};
const ep2: EpisodeItem = {
  id: "ep-2",
  ordinal: 2,
  name: "Серия 2",
  duration: 1540,
  hls_1080: "https://x/2.m3u8",
};
const preview: ReleasePreview = {
  id: 10302,
  name: { main: "Голубая шкатулка 2" },
  type: { value: "tv", description: "ТВ" },
  year: 2026,
  episodes_total: 12,
  poster: { src: "/p.jpg" },
};
const full: Release = { ...preview, episodes: [ep1, ep2] };

const EMPTY_BOOKMARKS = {
  WATCHING: [],
  PLANNED: [],
  POSTPONED: [],
  ABANDONED: [],
  NOT_INTERESTED: [],
  FAVORITES: [],
  WATCHED: [],
};

/** hls.js detachMedia() removes src and calls media.load(), resetting currentTime to 0. */
function installHlsTeardownReset(): void {
  HTMLMediaElement.prototype.load = vi.fn(function load(this: HTMLMediaElement) {
    Object.defineProperty(this, "currentTime", {
      configurable: true,
      writable: true,
      value: 0,
    });
    this.dispatchEvent(new Event("timeupdate"));
  });
}

function patchActiveSessionTeardown(): void {
  const session = activeSession();
  const originalDestroy = session?.destroy.getMockImplementation();
  session?.destroy.mockImplementation(() => {
    session.media?.load();
    originalDestroy?.();
  });
}

describe("watch progress when closing the player", () => {
  beforeEach(() => {
    resetHlsStub();
    installMediaElementStub();
    installHlsTeardownReset();
    setMediaDuration(1540);
    localStorage.clear();
    closePlayerShell();
    Element.prototype.scrollIntoView = vi.fn();
    tauri.invoke.mockReset();
    tauri.invoke.mockImplementation(async (command: string, args?: Record<string, unknown>) => {
      if (command === "player_resolve_source") return String(args?.source ?? "");
      if (command === "db_get_all_history") return [];
      if (command === "db_get_bookmarks") return [];
      if (command === "db_get_settings") return {};
      if (command === "app_get_status") return { is_alive: true, available_api_endpoints: [] };
      return null;
    });
    (window as unknown as { __TAURI_INTERNALS__: unknown }).__TAURI_INTERNALS__ = {};
    vi.mocked(catalogApi.getLatestReleases).mockResolvedValue([preview as unknown as Release]);
    vi.mocked(catalogApi.getRelease).mockResolvedValue(full);
    useCatalogStore.setState({
      history: [],
      hiddenContinue: [],
      bookmarks: EMPTY_BOOKMARKS,
      cachedReleases: {},
      latestReleases: [],
      genreStatus: "idle",
    });
  });

  it("keeps the watched position when hls.js resets the media element on close", async () => {
    render(<App />);
    await act(async () => {});
    const playButtons = await screen.findAllByRole("button", { name: /Смотреть/ });
    await act(async () => {
      fireEvent.click(playButtons[0]);
    });
    await act(async () => {});
    await screen.findByTestId("player-back-btn");
    patchActiveSessionTeardown();

    const video = document.querySelector("video") as HTMLVideoElement;
    await act(async () => {
      video.dispatchEvent(new Event("loadedmetadata"));
      video.currentTime = 60;
      video.dispatchEvent(new Event("timeupdate"));
    });
    expect(usePlayerStore.getState().currentTime).toBe(60);

    await act(async () => {
      fireEvent.click(screen.getByTestId("player-back-btn"));
    });
    await act(async () => {});

    const saved = tauri.invoke.mock.calls.filter(([cmd]) => cmd === "db_save_history");
    expect(saved.length).toBeGreaterThan(0);
    for (const [, args] of saved) {
      expect(args).toMatchObject({
        item: { last_position: 60, duration: 1540, is_completed: false },
      });
    }
    expect(useCatalogStore.getState().history[0]?.last_position).toBe(60);
    expect(
      nextWatchTarget(full.episodes, useCatalogStore.getState().history, full.id),
    ).toMatchObject({
      startPosition: 60,
      intent: "resume",
    });
    expect(screen.getByText("Продолжить просмотр")).toBeDefined();
  });

  it("does not record a zero position when closing before playback advances", async () => {
    render(<App />);
    await act(async () => {});
    const playButtons = await screen.findAllByRole("button", { name: /Смотреть/ });
    await act(async () => {
      fireEvent.click(playButtons[0]);
    });
    await act(async () => {});
    await screen.findByTestId("player-back-btn");
    patchActiveSessionTeardown();

    const video = document.querySelector("video") as HTMLVideoElement;
    await act(async () => {
      video.dispatchEvent(new Event("loadedmetadata"));
      video.dispatchEvent(new Event("timeupdate"));
    });

    await act(async () => {
      fireEvent.click(screen.getByTestId("player-back-btn"));
    });
    await act(async () => {});

    expect(tauri.invoke.mock.calls.filter(([cmd]) => cmd === "db_save_history")).toEqual([]);
    expect(useCatalogStore.getState().history).toEqual([]);
  });
});
