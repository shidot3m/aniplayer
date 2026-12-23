import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCatalogStore } from "@/features/catalog";
import { usePlayerStore } from "@/features/player";
import { ReleaseDetails } from "@/features/release";
import type { BookmarkCategory, BookmarkItem, Release } from "@/shared/types";
import { installTauriRuntime, uninstallTauriRuntime } from "./helpers/tauriRuntime";

const invoke = vi.hoisted(() => vi.fn());

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invoke(...args),
}));

const release: Release = {
  id: 4001,
  name: { main: "Ночной сеанс", english: "Night Screening" },
  type: { value: "tv", description: "ТВ" },
  year: 2026,
  poster: { src: "/poster.jpg", preview: "/poster-preview.jpg" },
  description: "Описание релиза",
  is_ongoing: false,
  episodes_total: 2,
  average_duration_of_episode: 24,
  genres: [{ id: 1, name: "Драма" }],
  episodes: [
    {
      id: "ep-1",
      name: "Первая",
      ordinal: 1,
      duration: 1440,
      preview: { src: "/ep-1.jpg" },
      hls_1080: "https://cdn/ep-1.m3u8",
    },
    {
      id: "ep-2",
      name: "Вторая",
      ordinal: 2,
      duration: 1440,
      hls_1080: "https://cdn/ep-2.m3u8",
    },
  ],
};

function emptyBookmarks(): Record<BookmarkCategory, BookmarkItem[]> {
  return {
    WATCHING: [],
    PLANNED: [],
    POSTPONED: [],
    ABANDONED: [],
    NOT_INTERESTED: [],
    FAVORITES: [],
    WATCHED: [],
  };
}

function renderDetails() {
  return render(<ReleaseDetails release={release} onBack={() => {}} />);
}

beforeEach(() => {
  installTauriRuntime();
  invoke.mockReset();
  invoke.mockResolvedValue(undefined);
  useCatalogStore.setState({
    history: [],
    bookmarks: emptyBookmarks(),
    cachedReleases: { [release.id]: release },
    latestReleases: [release],
  });
  usePlayerStore.setState({ preferredQuality: "1080p" });
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => [] } as Response),
  );
});

afterEach(() => {
  uninstallTauriRuntime();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Release page actions", () => {
  it("queues the whole Release from the hero download action", async () => {
    renderDetails();

    fireEvent.click(screen.getByRole("button", { name: "Скачать" }));

    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith(
        "downloader_start_release",
        expect.objectContaining({ releaseId: release.id }),
      ),
    );
  });

  it("starts one Episode from its card download action", async () => {
    renderDetails();

    fireEvent.click(screen.getAllByRole("button", { name: "Действия с эпизодом" })[0]);
    fireEvent.click(screen.getByRole("menuitem", { name: /Скачать эпизод/ }));

    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith(
        "downloader_start_episode",
        expect.objectContaining({
          releaseId: release.id,
          episode: expect.objectContaining({ episodeId: "ep-1", ordinal: 1 }),
        }),
      ),
    );
  });

  it("switches from the episodes panel to the related panel", async () => {
    renderDetails();

    expect(screen.getByText("Всего эпизодов: 2")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /Связанные/ }));

    expect(screen.queryByText("Всего эпизодов: 2")).toBeNull();
    await waitFor(() => expect(screen.getByText("Нет связанных сезонов")).toBeDefined());
  });
});
