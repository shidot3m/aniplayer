import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { playback } from "@/features/player/renderer/playbackSession";
import { usePlayerStore } from "@/features/player/state/playerStore";
import { usePlayerUiStore } from "@/features/player/state/playerUiStore";
import { PlayerOverlay } from "@/features/player/ui/PlayerOverlay";
import type { EpisodeItem, Release } from "@/shared/types";
import { installMediaElementStub, resetHlsStub, setMediaDuration } from "./helpers/playbackStubs";
import { closePlayerShell } from "./helpers/playerShell";

const tauri = vi.hoisted(() => ({ invoke: vi.fn() }));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => tauri.invoke(...(args as [])),
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(() => Promise.resolve(() => {})),
}));

const release: Release = {
  id: 10303,
  name: { main: "UI штат" },
  type: { value: "tv", description: "ТВ" },
  year: 2026,
  episodes_total: 2,
  poster: { src: "/poster.jpg" },
  episodes: [
    { id: "ep-1", ordinal: 1, name: "Серия 1", duration: 1440, hls_1080: "https://test/1.m3u8" },
    { id: "ep-2", ordinal: 2, name: "Серия 2", duration: 1440, hls_1080: "https://test/2.m3u8" },
  ],
};

const firstEpisode = release.episodes[0];

function renderOverlay(episode: EpisodeItem = firstEpisode) {
  return render(
    <PlayerOverlay
      release={release}
      episode={episode}
      onBack={() => {}}
      onGoToRelease={() => {}}
    />,
  );
}

describe("player chrome UI state", () => {
  beforeEach(() => {
    resetHlsStub();
    installMediaElementStub();
    setMediaDuration(1440);
    localStorage.clear();
    tauri.invoke.mockReset();
    tauri.invoke.mockImplementation(async (command: string, args?: Record<string, unknown>) =>
      command === "player_resolve_source" ? String(args?.source ?? "") : null,
    );
    (window as unknown as { __TAURI_INTERNALS__: unknown }).__TAURI_INTERNALS__ = {};
    closePlayerShell();
    usePlayerUiStore.setState({ isDrawerOpen: false, isSettingsOpen: false });
  });

  it("keeps the Episode drawer open across an Episode switch and closes it on demand", async () => {
    renderOverlay();
    await act(async () => {});

    fireEvent.click(screen.getByTestId("player-episode-drawer-btn"));
    expect(screen.getByRole("heading", { name: "Список эпизодов" })).toBeDefined();

    await act(async () => {
      await usePlayerStore.getState().playEpisode(release, release.episodes[1]);
    });
    expect(screen.getByRole("heading", { name: "Список эпизодов" })).toBeDefined();

    fireEvent.click(screen.getByLabelText("Закрыть окно"));
    expect(screen.queryByRole("heading", { name: "Список эпизодов" })).toBeNull();
  });

  it("keeps the settings menu open across an Episode switch", async () => {
    renderOverlay();
    await act(async () => {});

    fireEvent.click(screen.getByTitle("Настройки плеера"));
    expect(usePlayerUiStore.getState().isSettingsOpen).toBe(true);
    expect(screen.getByText("Скорость")).toBeDefined();

    await act(async () => {
      await usePlayerStore.getState().playEpisode(release, release.episodes[1]);
    });
    expect(usePlayerUiStore.getState().isSettingsOpen).toBe(true);
    expect(screen.getByText("Скорость")).toBeDefined();
  });

  it("resets the chrome when the player closes instead of the overlay unmounting", async () => {
    renderOverlay();
    await act(async () => {});
    fireEvent.click(screen.getByTestId("player-episode-drawer-btn"));
    expect(usePlayerUiStore.getState().isDrawerOpen).toBe(true);

    await act(async () => {
      await usePlayerStore.getState().closePlayer();
    });

    expect(usePlayerUiStore.getState().isDrawerOpen).toBe(false);
    expect(screen.queryByRole("heading", { name: "Список эпизодов" })).toBeNull();
  });

  it("keeps one chrome surface open at a time and leaves the transport alone", async () => {
    const setPaused = vi.spyOn(playback, "setPaused");
    const seek = vi.spyOn(playback, "seek");
    const setVolume = vi.spyOn(playback, "setVolume");
    renderOverlay();
    await act(async () => {});
    const before = usePlayerStore.getState();

    fireEvent.click(screen.getByTestId("player-episode-drawer-btn"));
    expect(usePlayerUiStore.getState().isDrawerOpen).toBe(true);

    fireEvent.click(screen.getByTitle("Настройки плеера"));
    expect(usePlayerUiStore.getState().isSettingsOpen).toBe(true);
    expect(usePlayerUiStore.getState().isDrawerOpen).toBe(false);

    fireEvent.click(screen.getByTitle("Настройки плеера"));
    expect(usePlayerUiStore.getState().isSettingsOpen).toBe(false);

    const after = usePlayerStore.getState();
    expect(after.isPlaying).toBe(before.isPlaying);
    expect(after.currentTime).toBe(before.currentTime);
    expect(setPaused).not.toHaveBeenCalled();
    expect(seek).not.toHaveBeenCalled();
    expect(setVolume).not.toHaveBeenCalled();
    setPaused.mockRestore();
    seek.mockRestore();
    setVolume.mockRestore();
  });
});
