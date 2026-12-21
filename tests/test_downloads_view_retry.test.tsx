import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useCatalogStore } from "@/features/catalog";
import { DownloadsView, useDownloadStore } from "@/features/downloads";
import { usePlayerStore } from "@/features/player";
import type { DownloadedEpisodeMeta, EpisodeItem, Release } from "@/shared/types";
import { installTauriRuntime, uninstallTauriRuntime } from "./helpers/tauriRuntime";

const invoke = vi.hoisted(() => vi.fn().mockResolvedValue(null));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invoke(...args),
}));

/** A FAILED row the startup pass left behind, with its own stored Quality and timecodes. */
function interruptedMeta(): DownloadedEpisodeMeta {
  return {
    episode_id: "ep-100",
    release_id: 42,
    episode_ordinal: 3,
    file_path: "downloads/42/3/index.m3u8",
    file_size: 0,
    quality: "1080p",
    opening_start: 23,
    opening_stop: 113,
    ending_start: null,
    ending_stop: null,
    download_status: "FAILED",
  };
}

function catalogEpisode(): EpisodeItem {
  return {
    id: "ep-100",
    ordinal: 3,
    hls_1080: "https://cdn/1080/index.m3u8",
    hls_720: "https://cdn/720/index.m3u8",
    hls_480: "https://cdn/480/index.m3u8",
    opening: { start: 30, stop: 120 },
    ending: { start: 900, stop: 990 },
  };
}

function release(episode: EpisodeItem): Release {
  return { id: 42, name: { main: "Тест" }, episodes: [episode] } as unknown as Release;
}

afterEach(() => {
  uninstallTauriRuntime();
  invoke.mockClear();
  useCatalogStore.setState({ latestReleases: [], history: [] });
  useDownloadStore.setState({ downloadedEpisodes: [], activeDownloads: {} });
  usePlayerStore.setState({ preferredQuality: "1080p" });
});

describe("retry from Downloads", () => {
  it("builds the same request shape from the catalog Episode at the preferred Quality", () => {
    const meta = interruptedMeta();
    installTauriRuntime();
    invoke.mockImplementation((cmd: string) =>
      Promise.resolve(cmd === "db_get_all_downloaded_episodes" ? [meta] : null),
    );
    useCatalogStore.setState({ latestReleases: [release(catalogEpisode())], history: [] });
    useDownloadStore.setState({ downloadedEpisodes: [meta] });
    // The stored row says 1080p; the request must follow the playback preference instead.
    usePlayerStore.setState({ preferredQuality: "480p" });

    render(<DownloadsView />);
    fireEvent.click(screen.getByLabelText("Скачать заново эпизод 3"));

    expect(invoke).toHaveBeenCalledWith("downloader_start_episode", {
      releaseId: 42,
      episode: {
        episodeId: "ep-100",
        ordinal: 3,
        m3u8Url: "https://cdn/480/index.m3u8",
        quality: "480p",
        opStart: 30,
        opStop: 120,
        edStart: 900,
        edStop: 990,
      },
    });
  });
});
