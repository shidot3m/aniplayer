import type { DownloadedEpisodeMeta, EpisodeItem, HistoryItem, VideoQuality } from "../types";

/** The HLS tiers an Episode can expose. */
type EpisodeStreams = Pick<EpisodeItem, "hls_1080" | "hls_720" | "hls_480">;

/** One resolved stream: the Quality it really is and the URL to load. */
export interface EpisodeSource {
  quality: VideoQuality;
  url: string;
}

/** The tier assumed when none is known: the middle one. */
const FALLBACK_QUALITY: VideoQuality = "720p";

/** A 24-minute episode: the duration assumed when neither the catalog nor the player knows one. */
export const DEFAULT_EPISODE_DURATION = 1440;

/** The share of an Episode that counts as finished. */
export const COMPLETION_THRESHOLD = 0.9;

/** The duration to show and save for an Episode, falling back to the default. */
export function effectiveDuration(duration?: number | null): number {
  return duration && duration > 0 ? duration : DEFAULT_EPISODE_DURATION;
}

/** Whether a playback position finishes an Episode of that duration. */
export function isCompleted(position: number, duration: number): boolean {
  return duration > 0 && position / duration >= COMPLETION_THRESHOLD;
}

/**
 * The History entry of an Episode at a playback position. Position and duration
 * are rounded in one place, so the stored row and its completion flag agree.
 */
export function historyEntryOf(
  releaseId: number,
  episode: Pick<EpisodeItem, "id" | "ordinal" | "duration">,
  position: number,
  duration?: number | null,
): HistoryItem {
  const total = Math.max(0, Math.round(effectiveDuration(duration || episode.duration)));
  const watched = Math.max(0, Math.round(position));
  return historyItemOf(releaseId, episode, watched, total, isCompleted(watched, total));
}

/**
 * The History entry of marking an Episode watched or unwatched by hand: watched
 * means its whole duration, unwatched means the beginning.
 */
export function watchedHistoryEntryOf(
  releaseId: number,
  episode: Pick<EpisodeItem, "id" | "ordinal" | "duration">,
  isWatched: boolean,
): HistoryItem {
  const total = Math.max(0, Math.round(effectiveDuration(episode.duration)));
  return historyItemOf(releaseId, episode, isWatched ? total : 0, total, isWatched);
}

function historyItemOf(
  releaseId: number,
  episode: Pick<EpisodeItem, "id" | "ordinal">,
  position: number,
  duration: number,
  isWatched: boolean,
): HistoryItem {
  return {
    release_id: releaseId,
    episode_id: episode.id,
    episode_ordinal: episode.ordinal,
    last_position: position,
    duration,
    is_completed: isWatched,
  };
}

/** The HLS tiers an Episode exposes, best first; a source-less Episode still offers a tier. */
export function getAvailableQualities(episode: EpisodeStreams | null | undefined): VideoQuality[] {
  if (!episode) return ["1080p", "720p", "480p"];
  const list: VideoQuality[] = [];
  if (episode.hls_1080) list.push("1080p");
  if (episode.hls_720) list.push("720p");
  if (episode.hls_480) list.push("480p");
  return list.length > 0 ? list : [FALLBACK_QUALITY];
}

/** Whether an Episode has any stream a player or a download could use. */
export function hasEpisodeSource(episode: EpisodeStreams): boolean {
  return Boolean(episode.hls_1080 || episode.hls_720 || episode.hls_480);
}

/** The Quality to play when the preferred one is missing from the Episode. */
export function resolveEpisodeQuality(
  episode: EpisodeStreams,
  preferred: VideoQuality,
): VideoQuality {
  const available = getAvailableQualities(episode);
  if (available.includes(preferred)) {
    return preferred;
  }
  return available[0] || FALLBACK_QUALITY;
}

/**
 * The stream an Episode exposes at one Quality, falling back to the best the
 * Episode has when that tier is missing. Both the store (which opens the media element) and
 * the overlay (which shows what is playing) resolve a source the same way.
 */
export function pickEpisodeSource(episode: EpisodeStreams, quality: VideoQuality): string {
  if (quality === "1080p" && episode.hls_1080) return episode.hls_1080;
  if (quality === "720p" && episode.hls_720) return episode.hls_720;
  if (quality === "480p" && episode.hls_480) return episode.hls_480;
  return episode.hls_1080 || episode.hls_720 || episode.hls_480 || "";
}

/**
 * The stream an Episode plays for a preferred Quality, with the Quality it really
 * resolved to: the one composition the player, the downloader and the offline
 * library share.
 */
export function episodeSourceOf(episode: EpisodeStreams, preferred: VideoQuality): EpisodeSource {
  const quality = resolveEpisodeQuality(episode, preferred);
  return { quality, url: pickEpisodeSource(episode, quality) };
}

/** The Quality a stored download quality string names; an unknown one is the neutral tier. */
export function qualityOf(value: string | null | undefined): VideoQuality {
  return value === "1080p" || value === "720p" || value === "480p" ? value : FALLBACK_QUALITY;
}

/**
 * The Episode projection of a Downloaded episode: one real source, the Offline
 * playlist, filed under the Quality that was downloaded. The fake triple where
 * the same file answered as 1080p, 720p and 480p is gone; the media element
 * reports the real duration, so none is invented here.
 */
export function offlineOf(meta: DownloadedEpisodeMeta): EpisodeItem {
  const sourceByQuality: Record<
    VideoQuality,
    Pick<EpisodeItem, "hls_1080" | "hls_720" | "hls_480">
  > = {
    "1080p": { hls_1080: meta.file_path },
    "720p": { hls_720: meta.file_path },
    "480p": { hls_480: meta.file_path },
  };
  return {
    id: meta.episode_id,
    ordinal: meta.episode_ordinal,
    ...sourceByQuality[qualityOf(meta.quality)],
    opening: { start: meta.opening_start, stop: meta.opening_stop },
    ending: { start: meta.ending_start, stop: meta.ending_stop },
  };
}
