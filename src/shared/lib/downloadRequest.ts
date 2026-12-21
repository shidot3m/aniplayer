import type { EpisodeItem, Release, VideoQuality } from "../types";
import { pickEpisodeSource, resolveEpisodeQuality } from "./episode";

/** The one failure line a Download that cannot start reports in the downloads widget. */
export const NO_DOWNLOAD_STREAM = "Поток для скачивания не найден";

/**
 * The Episode half of a Download: everything the downloader commands need about one
 * Episode, gathered once instead of field by field at every call site.
 */
export interface DownloadEpisodeRequest {
  episodeId: string;
  ordinal: number;
  m3u8Url: string;
  quality: VideoQuality;
  opStart: number | null;
  opStop: number | null;
  edStart: number | null;
  edStop: number | null;
}

/** The arguments of one started Download: its Release and the Episode request. */
export type DownloadRequest = {
  releaseId: number;
  episode: DownloadEpisodeRequest;
};

/** A Download that cannot start, in the shape the downloads widget reports failures. */
export interface DownloadFailureNotice {
  episodeId: string;
  releaseId: number;
  episodeOrdinal: number;
  message: string;
}

/**
 * The request for downloading one Episode, or null when it has no stream to download.
 * Quality is chosen exactly as playback chooses it: the preferred Quality when the
 * Episode has it, otherwise the best one it offers. Both the Release downloader and
 * the retry from Downloads go through here, so they send the same shape and the same
 * Quality rule.
 */
export function downloadRequestOf(
  release: Pick<Release, "id">,
  episode: EpisodeItem,
  preferredQuality: VideoQuality,
): DownloadRequest | null {
  const quality = resolveEpisodeQuality(episode, preferredQuality);
  const m3u8Url = pickEpisodeSource(episode, quality);
  if (!m3u8Url) return null;
  return {
    releaseId: release.id,
    episode: {
      episodeId: episode.id,
      ordinal: episode.ordinal,
      m3u8Url,
      quality,
      opStart: episode.opening?.start ?? null,
      opStop: episode.opening?.stop ?? null,
      edStart: episode.ending?.start ?? null,
      edStop: episode.ending?.stop ?? null,
    },
  };
}

/** The widget line for a Download that could not start, built in one place. */
export function downloadFailureNotice(
  identity: Pick<DownloadFailureNotice, "episodeId" | "releaseId" | "episodeOrdinal">,
  message: string,
): DownloadFailureNotice {
  return { ...identity, message };
}
