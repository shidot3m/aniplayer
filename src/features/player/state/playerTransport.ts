import { useCatalogStore } from "@/features/catalog";
import { playback } from "../renderer/playbackSession";
import { usePlayerStore } from "./playerStore";
import { saveSetting } from "./settings/settings";
import { clampVolume, SETTINGS } from "./settings/settingsSchema";

/**
 * The transport: every command that moves or silences the Playback session, and the narrow
 * selectors the overlay reads its state through. The UI, the hotkeys and the bottom bar all
 * come here, so there is one path to play/pause/seek/volume/speed.
 */

export const useIsPlaying = () => usePlayerStore((state) => state.isPlaying);
export const useCurrentTime = () => usePlayerStore((state) => state.currentTime);
export const useDuration = () => usePlayerStore((state) => state.duration);
export const useVolume = () => usePlayerStore((state) => state.volume);
export const useIsMuted = () => usePlayerStore((state) => state.isMuted);
export const useSpeed = () => usePlayerStore((state) => state.speed);
export const useActiveQuality = () => usePlayerStore((state) => state.activeQuality);

export function play(): void {
  usePlayerStore.setState({ isPlaying: true });
  playback.setPaused(false);
}

/** Pausing is the moment Watch progress is flushed, whichever control asked for it. */
function saveWatchProgress(): void {
  const { currentRelease, currentEpisode, currentTime, duration } = usePlayerStore.getState();
  if (!currentRelease || !currentEpisode || duration <= 0) return;
  useCatalogStore
    .getState()
    .saveWatchProgress(currentRelease, currentEpisode, currentTime, duration);
}

export function pause(): void {
  saveWatchProgress();
  usePlayerStore.setState({ isPlaying: false });
  playback.setPaused(true);
}

export function togglePlay(): void {
  if (usePlayerStore.getState().isPlaying) pause();
  else play();
}

export function seekTo(seconds: number): void {
  playback.seek(seconds);
}

export function seekRelative(offset: number): void {
  const { currentTime, duration } = usePlayerStore.getState();
  const limit = duration > 0 ? duration : Number.POSITIVE_INFINITY;
  seekTo(Math.max(0, Math.min(limit, currentTime + offset)));
}

export function previewVolume(volume: number): number {
  const clamped = clampVolume(volume) ?? SETTINGS.volume.defaultValue;
  const muted = clamped === 0;
  usePlayerStore.setState({ volume: clamped, isMuted: muted });
  playback.setVolume(clamped, muted);
  return clamped;
}

export async function setVolume(volume: number): Promise<void> {
  await saveSetting("volume", previewVolume(volume));
}

export function toggleMute(): void {
  const { volume, isMuted } = usePlayerStore.getState();
  usePlayerStore.setState({ isMuted: !isMuted });
  playback.setVolume(volume, !isMuted);
}

export function setSpeed(speed: number): void {
  usePlayerStore.setState({ speed });
  playback.setSpeed(speed);
}
