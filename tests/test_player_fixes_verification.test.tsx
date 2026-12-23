import { invoke } from "@tauri-apps/api/core";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePlayerStore } from "@/features/player";
import { pause, play, togglePlay } from "@/features/player/state/playerTransport";
import { PlaybackTab } from "@/features/settings/ui/PlaybackTab";
import { installTauriRuntime, uninstallTauriRuntime } from "./helpers/tauriRuntime";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

describe("Player and upscaler fixes", () => {
  beforeEach(() => {
    installTauriRuntime();
    vi.clearAllMocks();
    localStorage.clear();
  });

  afterEach(() => {
    uninstallTauriRuntime();
  });

  it("updates Play/Pause state without touching the backend", async () => {
    usePlayerStore.setState({ isPlaying: false });

    await play();
    expect(usePlayerStore.getState().isPlaying).toBe(true);

    await pause();
    expect(usePlayerStore.getState().isPlaying).toBe(false);

    await togglePlay();
    expect(usePlayerStore.getState().isPlaying).toBe(true);

    await togglePlay();
    expect(usePlayerStore.getState().isPlaying).toBe(false);

    expect(invoke).not.toHaveBeenCalled();
  });

  it("persists the upscaler preset through the settings adapter, even when disabled", async () => {
    vi.mocked(invoke).mockResolvedValue(null);

    usePlayerStore.setState({
      anime4kEnabled: false,
      anime4kPreset: "Mode A+A (HQ)",
    });

    render(<PlaybackTab />);

    fireEvent.click(screen.getByRole("button", { name: /Пресет Anime4K/ }));

    // Choose Mode B+B even while anime4k is disabled
    const bbBtn = screen.getByRole("menuitemradio", { name: /Mode B\+B \(HQ\)/ });
    expect(bbBtn.hasAttribute("disabled")).toBe(false);

    fireEvent.click(bbBtn);

    // Store must be updated
    expect(usePlayerStore.getState().anime4kPreset).toBe("Mode B+B (HQ)");

    // The Tauri adapter is the only writer: no second copy in browser storage
    expect(localStorage.getItem("aniplayer_anime4k_preset")).toBeNull();

    // db_save_setting must have been invoked
    expect(invoke).toHaveBeenCalledWith("db_save_setting", {
      key: "anime4k_preset",
      value: "Mode B+B (HQ)",
    });
  });
});
