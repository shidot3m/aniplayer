import { readFileSync } from "node:fs";
import { invoke } from "@tauri-apps/api/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePlayerStore } from "@/features/player";
import { playback } from "@/features/player/renderer/playbackSession";
import { loadSettings, saveSetting } from "@/features/player/state/settings/settings";
import {
  readSettings,
  SETTINGS,
  type SettingKey,
} from "@/features/player/state/settings/settingsSchema";
import type { VideoQuality } from "@/shared/types";
import { listSourceFiles, SRC_DIR, toSrcRelative } from "./helpers/srcTree";
import { installTauriRuntime, uninstallTauriRuntime } from "./helpers/tauriRuntime";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

/** Clears the persisted rows and the backend mock between tests. */
function resetSettingsStorage(): void {
  localStorage.clear();
  vi.mocked(invoke).mockReset();
}

describe("Setting schema", () => {
  it("answers every Setting with its default when nothing is stored", () => {
    expect(readSettings({})).toEqual({
      volume: 80,
      preferredQuality: "1080p",
      anime4kPreset: "Mode A+A (HQ)",
      anime4kEnabled: true,
      hotkeys: {
        togglePlay: "Space",
        seekBack: "ArrowLeft",
        seekForward: "ArrowRight",
        volumeUp: "ArrowUp",
        volumeDown: "ArrowDown",
        toggleMute: "KeyM",
        toggleFullscreen: "KeyF",
        skipOpEd: "KeyS",
        nextEpisode: "KeyN",
        prevEpisode: "KeyP",
      },
    });
  });

  it("ignores unknown keys and falls back for broken values without throwing", () => {
    const values = readSettings({
      mystery: "???",
      volume: "loud",
      preferred_quality: "4k",
      anime4k_preset: "Mode Fast (APU)",
      anime4k_enabled: "maybe",
      hotkeys: "{not json",
    });

    expect(values.volume).toBe(80);
    expect(values.preferredQuality).toBe("1080p");
    expect(values.anime4kPreset).toBe("Mode A+A (HQ)");
    expect(values.anime4kEnabled).toBe(true);
    expect(values.hotkeys.togglePlay).toBe("Space");
  });

  it("keeps Volume inside 0..100", () => {
    expect(readSettings({ volume: "150" }).volume).toBe(100);
    expect(readSettings({ volume: "-5" }).volume).toBe(0);
  });

  it("keeps a stored value the schema accepts", () => {
    const values = readSettings({
      volume: "42",
      preferred_quality: "720p",
      anime4k_enabled: "false",
      hotkeys: JSON.stringify({ togglePlay: "KeyX" }),
    });

    expect(values.volume).toBe(42);
    expect(values.preferredQuality).toBe("720p");
    expect(values.anime4kEnabled).toBe(false);
    expect(values.hotkeys.togglePlay).toBe("KeyX");
    expect(values.hotkeys.seekBack).toBe("ArrowLeft");
  });

  it("keeps every known action when the stored hotkeys hold an unknown one", () => {
    const values = readSettings({
      hotkeys: JSON.stringify({ togglePlay: "KeyX", timeTravel: "KeyT" }),
    });

    expect(values.hotkeys.togglePlay).toBe("KeyX");
    expect(values.hotkeys.seekBack).toBe("ArrowLeft");
    expect(values.hotkeys).not.toHaveProperty("timeTravel");
  });

  it("repairs only the broken hotkey action and keeps the rest", () => {
    const values = readSettings({
      hotkeys: JSON.stringify({ togglePlay: 42, volumeUp: "", seekBack: "KeyB" }),
    });

    expect(values.hotkeys.togglePlay).toBe("Space");
    expect(values.hotkeys.volumeUp).toBe("ArrowUp");
    expect(values.hotkeys.seekBack).toBe("KeyB");
  });

  it("falls back to every default hotkey when the stored JSON is broken or not an object", () => {
    expect(readSettings({ hotkeys: "{not json" }).hotkeys).toEqual(SETTINGS.hotkeys.defaultValue);
    expect(readSettings({ hotkeys: "[1,2,3]" }).hotkeys).toEqual(SETTINGS.hotkeys.defaultValue);
    expect(readSettings({ hotkeys: "null" }).hotkeys).toEqual(SETTINGS.hotkeys.defaultValue);
  });
});

describe("Setting persistence", () => {
  beforeEach(() => {
    resetSettingsStorage();
  });

  it("round-trips Settings through browser storage", async () => {
    await saveSetting("volume", 37);
    await saveSetting("preferredQuality", "720p");

    expect(localStorage.getItem("aniplayer_volume")).toBe("37");
    await expect(loadSettings()).resolves.toMatchObject({ volume: 37, preferredQuality: "720p" });
  });

  it("reads only the aniplayer_ namespace of browser storage", async () => {
    localStorage.setItem("aniplayer_volume", "55");
    localStorage.setItem("other_app_volume", "99");

    await expect(loadSettings()).resolves.toMatchObject({ volume: 55 });
  });

  it("writes nothing for a value no Setting accepts", async () => {
    await saveSetting("preferredQuality", "4k" as unknown as VideoQuality);
    await saveSetting("volume", Number.NaN);

    expect(localStorage.getItem("aniplayer_preferred_quality")).toBeNull();
    expect(localStorage.getItem("aniplayer_volume")).toBeNull();
  });

  it("round-trips through an injected adapter", async () => {
    const rows = new Map<string, string>();
    const adapter = {
      load: async () => Object.fromEntries(rows),
      save: async (key: string, value: string) => {
        rows.set(key, value);
      },
    };

    await saveSetting("anime4kEnabled", false, adapter);

    expect(rows.get("anime4k_enabled")).toBe("false");
    await expect(loadSettings(adapter)).resolves.toMatchObject({ anime4kEnabled: false });
  });
});

describe("Setting persistence in Tauri", () => {
  beforeEach(() => {
    installTauriRuntime();
    resetSettingsStorage();
  });

  afterEach(() => {
    uninstallTauriRuntime();
  });

  it("loads every Setting with one backend call", async () => {
    vi.mocked(invoke).mockResolvedValue({
      volume: "44",
      preferred_quality: "480p",
      unknown_key: "ignored",
    });

    await expect(loadSettings()).resolves.toMatchObject({ volume: 44, preferredQuality: "480p" });
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(vi.mocked(invoke).mock.calls[0][0]).toBe("db_get_settings");
  });

  it("saves through db_save_setting and not browser storage", async () => {
    vi.mocked(invoke).mockResolvedValue(null);

    await saveSetting("volume", 60);

    expect(invoke).toHaveBeenCalledWith("db_save_setting", { key: "volume", value: "60" });
    expect(localStorage.getItem("aniplayer_volume")).toBeNull();
  });
});

describe("Volume end-to-end", () => {
  beforeEach(() => {
    resetSettingsStorage();
    usePlayerStore.setState({ volume: 80, isMuted: false });
  });

  afterEach(() => {
    uninstallTauriRuntime();
  });

  it("restores Volume at startup", async () => {
    installTauriRuntime();
    vi.mocked(invoke).mockResolvedValue({ volume: "37" });
    const setVolume = vi.spyOn(playback, "setVolume");

    await usePlayerStore.getState().initSettings();

    expect(usePlayerStore.getState().volume).toBe(37);
    expect(usePlayerStore.getState().isMuted).toBe(false);
    expect(setVolume).toHaveBeenCalledWith(37, false);
    setVolume.mockRestore();
  });

  it("clamps Volume from the player or the Settings tab and persists it", async () => {
    installTauriRuntime();
    vi.mocked(invoke).mockResolvedValue(null);

    await usePlayerStore.getState().setVolume(150);

    expect(usePlayerStore.getState().volume).toBe(100);
    expect(invoke).toHaveBeenCalledWith("db_save_setting", { key: "volume", value: "100" });
  });

  it("keeps Volume in browser storage when there is no backend", async () => {
    await usePlayerStore.getState().setVolume(20);

    expect(localStorage.getItem("aniplayer_volume")).toBe("20");
  });
});

type PlayerSnapshot = ReturnType<typeof usePlayerStore.getState>;

/** The store's Setting fields at their schema defaults: a fresh process before initSettings. */
const DEFAULT_SETTINGS = Object.fromEntries(
  Object.entries(SETTINGS).map(([name, definition]) => [name, definition.defaultValue]),
) as Partial<PlayerSnapshot>;

function resetPlayerSettings(): void {
  usePlayerStore.setState({ ...DEFAULT_SETTINGS, isMuted: false });
}

interface RestartCase {
  setting: SettingKey;
  change: () => Promise<void>;
  expected: Partial<PlayerSnapshot>;
}

const RESTART_CASES: RestartCase[] = [
  {
    setting: "volume",
    change: () => usePlayerStore.getState().setVolume(37),
    expected: { volume: 37 },
  },
  {
    setting: "preferredQuality",
    change: () => usePlayerStore.getState().setPreferredQuality("720p"),
    expected: { preferredQuality: "720p" },
  },
  {
    setting: "anime4kPreset",
    change: () => usePlayerStore.getState().setAnime4kPreset("Mode B (HQ)"),
    expected: { anime4kPreset: "Mode B (HQ)" },
  },
  {
    setting: "anime4kEnabled",
    change: () => usePlayerStore.getState().setAnime4kEnabled(false),
    expected: { anime4kEnabled: false },
  },
  {
    setting: "hotkeys",
    change: () => usePlayerStore.getState().setHotkey("togglePlay", "KeyX"),
    expected: { hotkeys: { ...SETTINGS.hotkeys.defaultValue, togglePlay: "KeyX" } },
  },
];

describe.each([
  { runtime: "browser storage", backend: false },
  { runtime: "the SQLite backend", backend: true },
])("Every Setting survives a restart in $runtime", ({ backend }) => {
  const rows = new Map<string, string>();

  /** Resets the in-memory Setting values, then boots the store from what was persisted. */
  const restart = async (): Promise<void> => {
    resetPlayerSettings();
    await usePlayerStore.getState().initSettings();
  };

  beforeEach(() => {
    rows.clear();
    localStorage.clear();
    vi.mocked(invoke).mockReset();
    resetPlayerSettings();
    if (!backend) {
      uninstallTauriRuntime();
      return;
    }
    installTauriRuntime();
    vi.mocked(invoke).mockImplementation(async (command, args) => {
      if (command === "db_get_settings") return Object.fromEntries(rows);
      if (command === "db_save_setting") {
        const { key, value } = args as { key: string; value: string };
        rows.set(key, value);
      }
      return null;
    });
  });

  afterEach(() => {
    resetPlayerSettings();
    uninstallTauriRuntime();
  });

  it("covers every declared Setting", () => {
    expect(RESTART_CASES.map(({ setting }) => setting).sort()).toEqual(
      (Object.keys(SETTINGS) as SettingKey[]).sort(),
    );
  });

  it.each(RESTART_CASES)("$setting survives a restart", async ({ change, expected }) => {
    await change();

    await restart();

    expect(usePlayerStore.getState()).toMatchObject(expected);
  });
});

describe("Setting storage ownership", () => {
  const modulePrefix = "features/player/state/settings/";

  it("no code outside the settings module touches Setting storage directly", () => {
    // The catalog cache also uses browser storage, but for releases and bookmarks, not Settings.
    const storageKeys = Object.values(SETTINGS)
      .map((definition) => definition.key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join("|");
    const directStorage = new RegExp(
      `db_(?:get_settings|save_setting)|aniplayer_(?:${storageKeys})\\b`,
    );

    const offenders = listSourceFiles(SRC_DIR)
      .filter((file) => !toSrcRelative(file).startsWith(modulePrefix))
      .filter((file) => directStorage.test(readFileSync(file, "utf8")))
      .map(toSrcRelative);

    expect(offenders).toEqual([]);
  });

  it("leaves no shim of the retired Setting getters", () => {
    const retired = /fetchSettingsFromDb|getInitial(?:Volume|Hotkeys|Quality|Anime4k|Settings)/;

    const offenders = listSourceFiles(SRC_DIR)
      .filter((file) => retired.test(readFileSync(file, "utf8")))
      .map(toSrcRelative);

    expect(offenders).toEqual([]);
  });
});
