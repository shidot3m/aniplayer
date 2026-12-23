import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { usePlayerStore } from "@/features/player/state/playerStore";
import { usePlayerUiStore } from "@/features/player/state/playerUiStore";
import { PlayerOverlay } from "@/features/player/ui/PlayerOverlay";
import type { EpisodeItem, Release } from "../src/shared/types";
import { installMediaElementStub, resetHlsStub } from "./helpers/playbackStubs";

// Mock Tauri invoke
vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn().mockResolvedValue(null),
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(() => Promise.resolve(() => {})),
}));

const mockRelease: Release = {
  id: 10239,
  name: { main: "Адский режим", english: "Hell Mode", alternative: "ヘルモード" },
  type: { value: "tv", description: "ТВ" },
  year: 2025,
  episodes_total: 12,
  poster: { src: "/poster.jpg" },
  episodes: [
    { id: "ep1", ordinal: 1, name: "Серия 1" },
    { id: "ep2", ordinal: 2, name: "Серия 2" },
  ],
};

const mockEpisode: EpisodeItem = {
  id: "ep1",
  ordinal: 1,
  name: "Призыв в другой мир",
  duration: 1440,
};

function renderOverlay(episode: EpisodeItem = mockEpisode) {
  return render(
    <PlayerOverlay
      release={mockRelease}
      episode={episode}
      onBack={() => {}}
      onGoToRelease={() => {}}
    />,
  );
}

/** Is `first` before `second` in document order? */
function precedes(first: Element, second: Element): boolean {
  return Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);
}

describe("PlayerOverlay layout", () => {
  beforeEach(() => {
    resetHlsStub();
    installMediaElementStub();
    usePlayerUiStore.setState({ isDrawerOpen: false, isSettingsOpen: false });
    usePlayerStore.setState({ currentTime: 0, duration: 0, isPlaying: false });
  });

  it("lays the chrome out as islands: title, seek above the row, episode/transport/utilities", async () => {
    renderOverlay();
    await act(async () => {});

    // Title island top-left: back, Release name and meta.
    expect(screen.getByTestId("player-back-btn")).toBeDefined();
    expect(screen.getByText("Адский режим")).toBeDefined();
    expect(screen.getByText("ヘルモード")).toBeDefined();
    expect(screen.getByTestId("player-to-anime-btn")).toBeDefined();

    // The seek island carries the timecodes and the timeline.
    const seekIsland = screen.getByTestId("player-seek-island");
    expect(seekIsland.textContent).toContain("00:00");
    expect(screen.getByLabelText("Шкала времени")).toBeDefined();

    // The episode island carries the Ordinal, the name and the list button.
    const episodeIsland = screen.getByTestId("player-episode-island");
    expect(episodeIsland.textContent).toContain("Эпизод 1");
    expect(episodeIsland.textContent).toContain("Призыв в другой мир");
    expect(screen.getByTestId("player-episode-drawer-btn")).toBeDefined();

    // Transport island: prev, play/pause, next.
    const transportIsland = screen.getByTestId("player-transport-island");
    expect(transportIsland.contains(screen.getByTestId("player-prev-btn"))).toBe(true);
    expect(transportIsland.contains(screen.getByTestId("player-play-pause-btn"))).toBe(true);
    expect(transportIsland.contains(screen.getByTestId("player-next-btn"))).toBe(true);

    // Utilities island: Volume, settings, fullscreen.
    const utilitiesIsland = screen.getByTestId("player-utilities-island");
    expect(utilitiesIsland.contains(screen.getByRole("slider", { name: "Громкость" }))).toBe(true);
    expect(utilitiesIsland.contains(screen.getByTitle("Настройки плеера"))).toBe(true);
    expect(utilitiesIsland.contains(screen.getByTestId("player-fullscreen-btn"))).toBe(true);

    // The seek island is the row above the Control islands.
    expect(precedes(seekIsland, episodeIsland)).toBe(true);
    expect(precedes(seekIsland, transportIsland)).toBe(true);
    expect(precedes(seekIsland, utilitiesIsland)).toBe(true);
  });

  it("keeps the Episode list and the settings panel mutually exclusive and above the timeline", async () => {
    renderOverlay();
    await act(async () => {});
    const seekIsland = screen.getByTestId("player-seek-island");

    fireEvent.click(screen.getByTestId("player-episode-drawer-btn"));
    const drawer = screen.getByRole("dialog", { name: "Список эпизодов" });
    expect(precedes(drawer, seekIsland)).toBe(true);

    fireEvent.click(screen.getByTitle("Настройки плеера"));
    expect(screen.queryByRole("dialog", { name: "Список эпизодов" })).toBeNull();
    const settings = screen.getByRole("dialog", { name: "Настройки плеера" });
    expect(precedes(settings, seekIsland)).toBe(true);

    fireEvent.click(screen.getByTitle("Настройки плеера"));
    expect(screen.queryByRole("dialog", { name: "Настройки плеера" })).toBeNull();
  });

  it("lays the Frame scrim under the chrome and dismisses the panel from it", async () => {
    renderOverlay();
    await act(async () => {});

    fireEvent.click(screen.getByTestId("player-episode-drawer-btn"));
    const scrim = screen.getByLabelText("Закрыть панель плеера");
    expect(screen.getByTestId("player-bottom-chrome").contains(scrim)).toBe(false);

    fireEvent.click(scrim);
    expect(screen.queryByRole("dialog", { name: "Список эпизодов" })).toBeNull();
  });

  it("does not remount the frame or the islands when a panel opens or playback toggles", async () => {
    const { container } = renderOverlay();
    await act(async () => {});

    const video = container.querySelector("video");
    const seekIsland = screen.getByTestId("player-seek-island");
    const transportIsland = screen.getByTestId("player-transport-island");

    fireEvent.click(screen.getByTitle("Настройки плеера"));
    expect(container.querySelector("video")).toBe(video);
    expect(screen.getByTestId("player-seek-island")).toBe(seekIsland);
    expect(screen.getByTestId("player-transport-island")).toBe(transportIsland);
    // The entrance belongs to the panel, never to the chrome around it.
    expect(seekIsland.className).not.toContain("player-panel-enter");
    expect(container.querySelector(".player-panel-enter")).not.toBeNull();

    fireEvent.click(screen.getByTestId("player-play-pause-btn"));
    expect(container.querySelector("video")).toBe(video);
    expect(screen.getByTestId("player-transport-island")).toBe(transportIsland);
  });

  it("Escape closes the open panel before it leaves the player", async () => {
    const onBack = vi.fn();
    render(
      <PlayerOverlay
        release={mockRelease}
        episode={mockEpisode}
        onBack={onBack}
        onGoToRelease={() => {}}
      />,
    );
    await act(async () => {});

    fireEvent.click(screen.getByTitle("Настройки плеера"));
    expect(screen.getByRole("dialog", { name: "Настройки плеера" })).toBeDefined();

    fireEvent.keyDown(window, { code: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Настройки плеера" })).toBeNull();
    expect(onBack).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { code: "Escape" });
    await waitFor(() => expect(onBack).toHaveBeenCalledTimes(1));
  });

  it("feeds the OP/ED zones from the Episode's Skip timecodes", async () => {
    usePlayerStore.setState({ duration: 1440 });

    renderOverlay({
      ...mockEpisode,
      opening: { start: 60, stop: 150 },
      ending: { start: 1300, stop: 1390 },
    });
    await act(async () => {});

    const opening = screen.getByTestId("seekbar-opening-marker");
    expect(opening.getAttribute("style")).toContain("left: 4.1666");
    expect(opening.getAttribute("style")).toContain("width: 6.25");

    const ending = screen.getByTestId("seekbar-ending-marker");
    expect(ending.getAttribute("style")).toContain("left: 90.2777");
    expect(ending.getAttribute("style")).toContain("width: 6.25");
  });
});
