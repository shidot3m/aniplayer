import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useCatalogStore } from "@/features/catalog";
import { DownloadsView, useDownloadStore } from "@/features/downloads";
import type { DownloadedEpisodeMeta, HistoryItem } from "@/shared/types";
import { installTauriRuntime, uninstallTauriRuntime } from "./helpers/tauriRuntime";

const invoke = vi.hoisted(() => vi.fn().mockResolvedValue(null));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invoke(...args),
}));

function downloadedMeta(): DownloadedEpisodeMeta {
  return {
    episode_id: "ep-100",
    release_id: 42,
    episode_ordinal: 3,
    file_path: "downloads/42/3/index.m3u8",
    file_size: 1024,
    quality: "1080p",
    download_status: "COMPLETED",
  };
}

function watchedEntry(releaseId: number): HistoryItem {
  return {
    release_id: releaseId,
    episode_id: "ep-100",
    episode_ordinal: 3,
    last_position: 1440,
    duration: 1440,
    is_completed: true,
  };
}

function renderLibrary(history: HistoryItem[]) {
  installTauriRuntime();
  invoke.mockImplementation((cmd: string) =>
    Promise.resolve(cmd === "db_get_all_downloaded_episodes" ? [downloadedMeta()] : null),
  );
  useDownloadStore.setState({ downloadedEpisodes: [downloadedMeta()] });
  useCatalogStore.setState({ latestReleases: [], history });
  return render(<DownloadsView />);
}

afterEach(() => {
  uninstallTauriRuntime();
  invoke.mockClear();
  useCatalogStore.setState({ latestReleases: [], history: [] });
  useDownloadStore.setState({ downloadedEpisodes: [], activeDownloads: {} });
});

describe("Downloads watched badge", () => {
  it("ignores another Release's history for the same Episode id", () => {
    renderLibrary([watchedEntry(7)]);
    expect(screen.queryByText("Просмотрен")).toBeNull();
  });

  it("marks the Episode watched inside its own Release", () => {
    renderLibrary([watchedEntry(42)]);
    expect(screen.getByText("Просмотрен")).toBeDefined();
  });
});
