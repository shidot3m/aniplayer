import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDownloadStore } from "@/features/downloads";
import { usePlayerStore } from "@/features/player";
import { useReleaseDownloader } from "@/features/release/hooks/useReleaseDownloader";
import type { EpisodeItem, Release } from "@/shared/types";
import { installTauriRuntime, uninstallTauriRuntime } from "./helpers/tauriRuntime";

const invoke = vi.hoisted(() => vi.fn());

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invoke(...args),
}));

function episode(overrides: Partial<EpisodeItem> = {}): EpisodeItem {
  return {
    id: "ep-100",
    ordinal: 3,
    hls_1080: "https://cdn/1080/index.m3u8",
    opening: { start: 23, stop: 113 },
    ending: { start: 800, stop: 890 },
    ...overrides,
  };
}

function release(episodes: EpisodeItem[]): Release {
  return {
    id: 42,
    name: { main: "Тест" },
    episodes,
  } as unknown as Release;
}

async function downloadEp(ep: EpisodeItem, rel: Release) {
  const { result } = renderHook(() => useReleaseDownloader(rel));
  await result.current.handleDownload(ep);
  return result;
}

beforeEach(() => {
  installTauriRuntime();
  invoke.mockReset();
  vi.spyOn(window, "alert").mockImplementation(() => {});
});

afterEach(() => {
  uninstallTauriRuntime();
  vi.restoreAllMocks();
  useDownloadStore.setState({ activeDownloads: {}, isWidgetVisible: true });
  usePlayerStore.setState({ preferredQuality: "1080p" });
});

describe("release downloader reports through the widget, not native dialogs", () => {
  it("a missing stream becomes a failure line in the downloads widget", async () => {
    const ep = episode({ hls_1080: null, hls_720: null, hls_480: null });
    await downloadEp(ep, release([ep]));

    expect(window.alert).not.toHaveBeenCalled();
    expect(useDownloadStore.getState().activeDownloads["ep-100"]).toMatchObject({
      episodeId: "ep-100",
      releaseId: 42,
      episodeOrdinal: 3,
      status: "FAILED",
      error: "Поток для скачивания не найден",
    });
  });

  it("a failed start reports the backend error as a failure line", async () => {
    invoke.mockRejectedValueOnce("network down");
    const ep = episode();
    await downloadEp(ep, release([ep]));

    expect(window.alert).not.toHaveBeenCalled();
    expect(useDownloadStore.getState().activeDownloads["ep-100"]).toMatchObject({
      status: "FAILED",
      error: "Ошибка: network down",
    });
  });

  it("a started download asks the backend and shows no native dialog", async () => {
    invoke.mockResolvedValueOnce("Started downloading episode 3");
    const ep = episode();
    await downloadEp(ep, release([ep]));

    expect(window.alert).not.toHaveBeenCalled();
    expect(invoke).toHaveBeenCalledWith(
      "downloader_start_episode",
      expect.objectContaining({ releaseId: 42 }),
    );
    // The success line comes from backend progress events, so the hook adds no notice itself.
    expect(useDownloadStore.getState().activeDownloads["ep-100"]).toBeUndefined();
  });

  it("requests a 720p-only episode at 720p, never a hardcoded 1080p", async () => {
    invoke.mockResolvedValueOnce("Started downloading episode 3");
    const ep = episode({ hls_1080: null, hls_720: "https://cdn/720/index.m3u8" });
    await downloadEp(ep, release([ep]));

    expect(invoke).toHaveBeenCalledWith("downloader_start_episode", {
      releaseId: 42,
      episode: {
        episodeId: "ep-100",
        ordinal: 3,
        m3u8Url: "https://cdn/720/index.m3u8",
        quality: "720p",
        opStart: 23,
        opStop: 113,
        edStart: 800,
        edStop: 890,
      },
    });
  });

  it("follows the preferred Quality Setting, as playback does", async () => {
    invoke.mockResolvedValueOnce("Started downloading episode 3");
    usePlayerStore.setState({ preferredQuality: "720p" });
    const ep = episode({ hls_720: "https://cdn/720/index.m3u8" });
    await downloadEp(ep, release([ep]));

    expect(invoke).toHaveBeenCalledWith(
      "downloader_start_episode",
      expect.objectContaining({
        episode: expect.objectContaining({
          quality: "720p",
          m3u8Url: "https://cdn/720/index.m3u8",
        }),
      }),
    );
  });

  it("sends every downloadable episode of a batch in the same request shape", async () => {
    invoke.mockResolvedValueOnce(2);
    const eps = [
      episode({ id: "a", hls_1080: null, hls_720: "https://cdn/a/720.m3u8" }),
      episode({ id: "b", hls_1080: "https://cdn/b/1080.m3u8" }),
    ];
    const { result } = renderHook(() => useReleaseDownloader(release(eps)));
    await result.current.handleDownloadAll();

    expect(invoke).toHaveBeenCalledWith("downloader_start_release", {
      releaseId: 42,
      episodes: [
        expect.objectContaining({
          episodeId: "a",
          quality: "720p",
          m3u8Url: "https://cdn/a/720.m3u8",
        }),
        expect.objectContaining({
          episodeId: "b",
          quality: "1080p",
          m3u8Url: "https://cdn/b/1080.m3u8",
        }),
      ],
    });
  });

  it("a release with no streams reports a failure line for the whole batch", async () => {
    const eps = [episode({ id: "a", hls_1080: null }), episode({ id: "b", hls_1080: null })];
    const { result } = renderHook(() => useReleaseDownloader(release(eps)));
    await result.current.handleDownloadAll();

    expect(window.alert).not.toHaveBeenCalled();
    expect(useDownloadStore.getState().activeDownloads["release-42"]).toMatchObject({
      status: "FAILED",
      error: "Нет доступных видеопотоков для скачивания этого тайтла",
    });
  });
});
