import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCatalogStore } from "@/features/catalog";
import { ContinueWatching } from "@/features/continue-watching";
import { usePlayerStore } from "@/features/player";
import type { HistoryItem, Release } from "@/shared/types";

const mockRelease: Release = {
  id: 2001,
  name: {
    main: "Тестовый тайтл",
    english: "Test Release",
    alternative: "テスト",
  },
  type: { value: "tv", description: "ТВ" },
  year: 2025,
  season: { value: "winter", description: "Зима" },
  poster: { src: "/poster.jpg", preview: "/preview.jpg", thumbnail: "/thumb.jpg" },
  description: "Тестовое описание",
  episodes_total: 3,
  average_duration_of_episode: 24,
  genres: [{ id: 1, name: "Экшен" }],
  episodes: [
    { id: "ep-1", name: "Серия 1", ordinal: 1, hls_1080: "https://stream/ep1.m3u8" },
    { id: "ep-2", name: "Серия 2", ordinal: 2, hls_1080: "https://stream/ep2.m3u8" },
    { id: "ep-3", name: "Серия 3", ordinal: 3, hls_1080: "https://stream/ep3.m3u8" },
  ],
};

const episode2 = mockRelease.episodes[1];

function baseHistoryItem(overrides: Partial<HistoryItem>): HistoryItem {
  return {
    release_id: mockRelease.id,
    episode_id: "ep-2",
    episode_ordinal: 2,
    last_position: 0,
    duration: 2924,
    is_completed: false,
    updated_at: new Date().toISOString(),
    ...overrides,
  };
}

describe("ContinueWatching resume position", () => {
  beforeEach(() => {
    useCatalogStore.setState({
      history: [],
      hiddenContinue: [],
      bookmarks: {
        WATCHING: [],
        PLANNED: [],
        POSTPONED: [],
        ABANDONED: [],
        NOT_INTERESTED: [],
        FAVORITES: [],
        WATCHED: [],
      },
      cachedReleases: { [mockRelease.id]: mockRelease },
      latestReleases: [mockRelease],
    });
  });

  it.each(["WATCHED", "PLANNED", "ABANDONED"] as const)(
    "excludes %s despite saved progress",
    (category) => {
      useCatalogStore.setState({
        history: [baseHistoryItem({ last_position: 76 })],
        bookmarks: {
          ...useCatalogStore.getState().bookmarks,
          [category]: [{ release_id: mockRelease.id, category, release_data_json: "{}" }],
        },
      });
      render(<ContinueWatching onSelectRelease={vi.fn()} />);
      expect(screen.queryByText("Продолжить просмотр")).toBeNull();
    },
  );

  it("hides only the card until playback saves progress again", async () => {
    const history = [baseHistoryItem({ last_position: 76 })];
    useCatalogStore.setState({ history });
    const { unmount } = render(<ContinueWatching onSelectRelease={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Убрать из продолжения/ }));
    expect(screen.queryByText("Продолжить просмотр")).toBeNull();
    expect(useCatalogStore.getState().history).toEqual(history);
    expect(localStorage.getItem("aniplayer_hidden_continue")).toBe("[2001]");
    unmount();
    await useCatalogStore.getState().saveWatchProgress(mockRelease, episode2, 80, 1440);
    expect(useCatalogStore.getState().hiddenContinue).toEqual([]);
  });

  it("resumes an in-progress episode at the saved position", () => {
    useCatalogStore.setState({ history: [baseHistoryItem({ last_position: 76 })] });
    const playEpisode = vi.fn().mockResolvedValue(undefined);
    usePlayerStore.setState({ playEpisode });

    render(<ContinueWatching onSelectRelease={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /Продолжить/ }));

    expect(playEpisode).toHaveBeenCalledWith(mockRelease, episode2, 76);
  });

  it("treats an entry past the completion threshold as finished even when its flag says otherwise", () => {
    useCatalogStore.setState({
      history: [
        baseHistoryItem({
          episode_id: "ep-1",
          episode_ordinal: 1,
          last_position: 2924,
          duration: 2924,
          is_completed: false,
        }),
      ],
    });
    const playEpisode = vi.fn().mockResolvedValue(undefined);
    usePlayerStore.setState({ playEpisode });

    render(<ContinueWatching onSelectRelease={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /Начать серию/ }));

    expect(playEpisode).toHaveBeenCalledWith(mockRelease, episode2, 0);
  });

  it("starts the next unwatched episode from the beginning", () => {
    useCatalogStore.setState({
      history: [
        baseHistoryItem({
          episode_id: "ep-1",
          episode_ordinal: 1,
          last_position: 2924,
          is_completed: true,
        }),
      ],
    });
    const playEpisode = vi.fn().mockResolvedValue(undefined);
    usePlayerStore.setState({ playEpisode });

    render(<ContinueWatching onSelectRelease={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /Начать серию/ }));

    expect(playEpisode).toHaveBeenCalledWith(mockRelease, episode2, 0);
  });

  it("keeps a stored position without inventing a duration", () => {
    useCatalogStore.setState({
      history: [baseHistoryItem({ last_position: 76, duration: 0 })],
    });

    render(<ContinueWatching onSelectRelease={() => {}} />);

    expect(screen.getByText("01:16")).toBeDefined();
    expect(screen.getByText("0%")).toBeDefined();
    expect(screen.queryByText("24:00")).toBeNull();
  });

  it("opens the Release from the card", () => {
    useCatalogStore.setState({ history: [baseHistoryItem({ last_position: 76 })] });
    const onSelectRelease = vi.fn();
    render(<ContinueWatching onSelectRelease={onSelectRelease} />);

    fireEvent.click(screen.getByRole("button", { name: "Открыть Тестовый тайтл" }));

    expect(onSelectRelease).toHaveBeenCalledWith(mockRelease);
  });

  it("keeps the quick Bookmark from playing or opening the Release", () => {
    useCatalogStore.setState({ history: [baseHistoryItem({ last_position: 76 })] });
    const playEpisode = vi.fn().mockResolvedValue(undefined);
    usePlayerStore.setState({ playEpisode });
    const onSelectRelease = vi.fn();
    render(<ContinueWatching onSelectRelease={onSelectRelease} />);

    fireEvent.click(screen.getByRole("button", { name: "Добавить в закладки" }));

    expect(playEpisode).not.toHaveBeenCalled();
    expect(onSelectRelease).not.toHaveBeenCalled();
  });
});
