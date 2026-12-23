import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useCatalogStore } from "@/features/catalog";
import { DownloadsView, useDownloadStore } from "@/features/downloads";
import type { DownloadedEpisodeMeta, DownloadProgressEvent } from "@/shared/types";
import { installTauriRuntime, uninstallTauriRuntime } from "./helpers/tauriRuntime";

const invoke = vi.hoisted(() => vi.fn().mockResolvedValue(null));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invoke(...args),
}));

function downloadingMeta(): DownloadedEpisodeMeta {
  return {
    episode_id: "ep-100",
    release_id: 42,
    episode_ordinal: 3,
    file_path: "downloads/42/3/index.m3u8",
    file_size: 0,
    quality: "1080p",
    download_status: "DOWNLOADING",
  };
}

function progress(percent: number): DownloadProgressEvent {
  return {
    episodeId: "ep-100",
    releaseId: 42,
    episodeOrdinal: 3,
    totalSegments: 10,
    downloadedSegments: 4,
    downloadedBytes: 1024,
    speed: 512,
    percent,
    status: "DOWNLOADING",
    error: null,
  };
}

afterEach(() => {
  uninstallTauriRuntime();
  invoke.mockClear();
  useCatalogStore.setState({ latestReleases: [], history: [] });
  useDownloadStore.setState({ downloadedEpisodes: [], activeDownloads: {} });
});

describe("Downloads progress", () => {
  it("shows the live progress of a downloading episode", () => {
    installTauriRuntime();
    invoke.mockImplementation((cmd: string) =>
      Promise.resolve(cmd === "db_get_all_downloaded_episodes" ? [downloadingMeta()] : null),
    );
    useDownloadStore.setState({
      downloadedEpisodes: [downloadingMeta()],
      activeDownloads: { "ep-100": progress(38) },
    });

    render(<DownloadsView />);

    const bar = screen.getByRole("progressbar", { name: "Загрузка эпизода 3" });
    expect(bar.getAttribute("aria-valuenow")).toBe("38");
  });

  it("cancels the downloading episode from its row", async () => {
    installTauriRuntime();
    invoke.mockImplementation((cmd: string) =>
      Promise.resolve(cmd === "db_get_all_downloaded_episodes" ? [downloadingMeta()] : null),
    );
    useDownloadStore.setState({
      downloadedEpisodes: [downloadingMeta()],
      activeDownloads: { "ep-100": progress(38) },
    });

    render(<DownloadsView />);
    fireEvent.click(screen.getByRole("button", { name: "Отменить загрузку эпизода 3" }));

    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith("downloader_cancel_episode", { episodeId: "ep-100" }),
    );
  });
});
