import { useState } from "react";
import { useDownloadStore } from "@/features/downloads";
import { usePlayerStore } from "@/features/player";
import {
  type DownloadRequest,
  downloadFailureNotice,
  downloadRequestOf,
  NO_DOWNLOAD_STREAM,
} from "@/shared/lib/downloadRequest";
import { call } from "@/shared/lib/ipc";
import type { EpisodeItem, Release } from "@/shared/types";

export function useReleaseDownloader(release: Release) {
  const [downloadingEpIds, setDownloadingEpIds] = useState<Record<string, boolean>>({});
  const [isDownloadingAll, setIsDownloadingAll] = useState(false);
  const notifyFailure = useDownloadStore((s) => s.notifyFailure);
  const preferredQuality = usePlayerStore((s) => s.preferredQuality);

  const handleDownload = async (ep: EpisodeItem) => {
    setDownloadingEpIds((prev) => ({ ...prev, [ep.id]: true }));
    try {
      const request = downloadRequestOf(release, ep, preferredQuality);
      if (!request) {
        notifyFailure(
          downloadFailureNotice(
            { episodeId: ep.id, releaseId: release.id, episodeOrdinal: ep.ordinal },
            NO_DOWNLOAD_STREAM,
          ),
        );
        return;
      }
      await call("downloader_start_episode", request);
      // Success needs no message of its own: the backend starts emitting `download-progress`
      // for the accepted task, and the floating widget shows the running line.
    } catch (err) {
      console.error("Failed to start download:", err);
      notifyFailure(
        downloadFailureNotice(
          { episodeId: ep.id, releaseId: release.id, episodeOrdinal: ep.ordinal },
          `Ошибка: ${err}`,
        ),
      );
    } finally {
      setDownloadingEpIds((prev) => ({ ...prev, [ep.id]: false }));
    }
  };

  const handleDownloadAll = async () => {
    const batchId = `release-${release.id}`;
    const requests = (release.episodes || [])
      .map((ep) => downloadRequestOf(release, ep, preferredQuality))
      .filter((request): request is DownloadRequest => request !== null);
    if (requests.length === 0) {
      notifyFailure(
        downloadFailureNotice(
          { episodeId: batchId, releaseId: release.id, episodeOrdinal: 0 },
          "Нет доступных видеопотоков для скачивания этого тайтла",
        ),
      );
      return;
    }

    setIsDownloadingAll(true);
    try {
      await call("downloader_start_release", {
        releaseId: release.id,
        episodes: requests.map((request) => request.episode),
      });
      // Each queued episode reports through the widget as its `download-progress` events arrive.
    } catch (err) {
      console.error("Failed to start batch download:", err);
      notifyFailure(
        downloadFailureNotice(
          { episodeId: batchId, releaseId: release.id, episodeOrdinal: 0 },
          `Ошибка при запуске загрузки: ${err}`,
        ),
      );
    } finally {
      setIsDownloadingAll(false);
    }
  };

  return { downloadingEpIds, isDownloadingAll, handleDownload, handleDownloadAll };
}
