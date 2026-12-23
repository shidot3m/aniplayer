import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ANIME4K_PRESETS, usePlayerStore } from "@/features/player";
import { DEFAULT_ANIME4K_PRESET } from "@/features/player/state/playerStoreDefaults";
import { readSettings } from "@/features/player/state/settings/settingsSchema";
import { PlaybackTab } from "@/features/settings/ui/PlaybackTab";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn().mockResolvedValue(null),
}));

describe("Anime4K preset list", () => {
  it("offers the four presets that exist, and no invented alias", () => {
    expect(ANIME4K_PRESETS.map((preset) => preset.id)).toEqual([
      "Mode A (HQ)",
      "Mode A+A (HQ)",
      "Mode B (HQ)",
      "Mode B+B (HQ)",
    ]);
  });

  it("describes every preset the list offers", () => {
    for (const preset of ANIME4K_PRESETS) {
      expect(preset.label, preset.id).toBeTruthy();
      expect(preset.description, preset.id).toBeTruthy();
    }
  });

  it("keeps the four presets behind one select and applies the chosen one", () => {
    usePlayerStore.setState({ anime4kEnabled: true, anime4kPreset: "Mode A+A (HQ)" });

    render(<PlaybackTab />);

    expect(screen.queryAllByRole("menuitemradio")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: /Пресет Anime4K/ }));

    const ids = ANIME4K_PRESETS.map((preset) => preset.id);
    expect(screen.getAllByRole("menuitemradio")).toHaveLength(ids.length);
    expect(screen.queryByText(/APU/i)).toBeNull();

    fireEvent.click(screen.getByRole("menuitemradio", { name: /Mode B \(HQ\)/ }));

    expect(usePlayerStore.getState().anime4kPreset).toBe("Mode B (HQ)");
    expect(screen.queryAllByRole("menuitemradio")).toHaveLength(0);
  });

  it("keeps keyboard navigation and closes the select on Escape or an outside click", () => {
    render(<PlaybackTab />);
    const open = () => fireEvent.click(screen.getByRole("button", { name: /Пресет Anime4K/ }));

    open();
    const options = screen.getAllByRole("menuitemradio");
    options[0].focus();
    fireEvent.keyDown(options[0], { key: "ArrowDown" });
    expect(document.activeElement).toBe(options[1]);
    fireEvent.keyDown(options[1], { key: "Escape" });
    expect(screen.queryAllByRole("menuitemradio")).toHaveLength(0);

    open();
    fireEvent.mouseDown(document.body);
    expect(screen.queryAllByRole("menuitemradio")).toHaveLength(0);
  });

  it("comes back as the default when a stored preset names a mode that does not exist", () => {
    for (const stored of ["Mode Fast (APU)", "Mode C (HQ)", "Mode C+A (HQ)"]) {
      expect(readSettings({ anime4k_preset: stored }).anime4kPreset, stored).toBe(
        DEFAULT_ANIME4K_PRESET,
      );
    }
  });
});
