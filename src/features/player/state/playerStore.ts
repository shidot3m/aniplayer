import { create } from "zustand";
import { API_BASE_URL } from "@/shared/lib/constants";
import { call, inTauri } from "@/shared/lib/ipc";
import type { PlayerHotkeysConfig, ReleaseDetails, VideoQuality } from "@/shared/types";
import { exitAnyFullscreen } from "../renderer/fullscreen";
import { playback } from "../renderer/playbackSession";
import { resolvePlayableUrl } from "../renderer/sourceUrl";
import {
  DEFAULT_HOTKEYS,
  type PlayerState,
  pickEpisodeSource,
  resolveEpisodeQuality,
} from "./playerStoreDefaults";
import { loadSettings, saveSetting } from "./settings/settings";
import { clampVolume, SETTINGS } from "./settings/settingsSchema";

export { DEFAULT_HOTKEYS };

const asMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

export const usePlayerStore = create<PlayerState>((set, get) => ({
  isPlayerOpen: false,
  isPlaying: false,
  currentTime: 0,
  duration: 0,
  volume: SETTINGS.volume.defaultValue,
  isMuted: false,
  speed: 1.0,
  anime4kPreset: SETTINGS.anime4kPreset.defaultValue,
  anime4kEnabled: SETTINGS.anime4kEnabled.defaultValue,
  enhancementFault: null,
  autoSkipOpening: true,
  autoSkipEnding: true,
  autoSkipOpEd: true,
  autoplayNext: true,
  activeQuality: "1080p",
  preferredQuality: SETTINGS.preferredQuality.defaultValue,
  hotkeys: SETTINGS.hotkeys.defaultValue,
  currentRelease: null,
  currentEpisode: null,
  isDrawerOpen: false,
  isSettingsOpen: false,
  playbackError: null,

  openPlayer: async (release, episode, startPos = 0) => {
    let activeRelease = release;
    let activeEpisode = episode;

    if (!activeEpisode.hls_1080 && !activeEpisode.hls_720 && !activeEpisode.hls_480) {
      try {
        let fullRel: ReleaseDetails | null = null;
        if (inTauri()) {
          fullRel = await call<ReleaseDetails>("api_get_release", {
            idOrAlias: String(release.id),
          }).catch(() => null);
        }
        if (!fullRel) {
          const res = await fetch(`${API_BASE_URL}/anime/releases/${release.id}`).catch(() => null);
          if (res?.ok) fullRel = await res.json();
        }
        if (fullRel?.episodes?.length) {
          activeRelease = fullRel;
          const found = fullRel.episodes.find(
            (e) => e.id === episode.id || e.ordinal === episode.ordinal,
          );
          if (found) activeEpisode = found;
        }
      } catch (err) {
        console.error("Failed to load full release in openPlayer:", err);
      }
    }

    const resolvedQuality = resolveEpisodeQuality(activeEpisode, get().preferredQuality);
    const state = get();
    const source = pickEpisodeSource(activeEpisode, resolvedQuality);

    set({
      isPlayerOpen: true,
      currentRelease: activeRelease,
      currentEpisode: activeEpisode,
      currentTime: startPos,
      duration: activeEpisode.duration || 0,
      isPlaying: true,
      activeQuality: resolvedQuality,
      playbackError: null,
    });

    try {
      const url = await resolvePlayableUrl(source);
      playback.open(url, startPos, {
        volume: state.volume,
        muted: state.isMuted,
        speed: state.speed,
      });
    } catch (error) {
      set({ isPlaying: false, playbackError: asMessage(error) });
    }
  },

  playEpisode: async (release, episode, startPos = 0) => {
    await get().openPlayer(release, episode, startPos);
  },

  closePlayer: async () => {
    playback.close();
    await exitAnyFullscreen();

    set({
      isPlayerOpen: false,
      isPlaying: false,
      currentRelease: null,
      currentEpisode: null,
      playbackError: null,
    });
  },

  reportFault: async (message) => {
    // The overlay stays mounted to show the reason, so this does not run closePlayer;
    // it is the second half of the same rule: the store ends the session, not the view.
    set({ isPlaying: false, playbackError: message });
    playback.close();
  },

  play: async () => {
    set({ isPlaying: true });
    playback.setPaused(false);
  },

  pause: async () => {
    set({ isPlaying: false });
    playback.setPaused(true);
  },

  togglePlay: async () => {
    if (get().isPlaying) {
      await get().pause();
    } else {
      await get().play();
    }
  },

  seek: async (seconds: number) => {
    set({ currentTime: seconds });
    playback.seek(seconds);
  },

  seekTo: async (seconds: number) => {
    await get().seek(seconds);
  },

  seekRelative: async (offset: number) => {
    const newPos = Math.max(0, get().currentTime + offset);
    await get().seek(newPos);
  },

  setVolume: async (volume: number) => {
    const clamped = clampVolume(volume) ?? SETTINGS.volume.defaultValue;
    const muted = clamped === 0;
    set({ volume: clamped, isMuted: muted });
    playback.setVolume(clamped, muted);
    await saveSetting("volume", clamped);
  },

  toggleMute: async () => {
    const isMuted = !get().isMuted;
    set({ isMuted });
    playback.setVolume(get().volume, isMuted);
  },

  setSpeed: async (speed: number) => {
    set({ speed });
    playback.setSpeed(speed);
  },

  setAnime4kPreset: async (preset: string) => {
    set({ anime4kPreset: preset });
    await saveSetting("anime4kPreset", preset);
  },

  setAnime4kEnabled: async (enabled: boolean) => {
    // Asking for the enhancement again is a fresh attempt: the renderer's last refusal is
    // dropped, so a refused adapter can be retried without restarting the app.
    set({ anime4kEnabled: enabled, enhancementFault: enabled ? null : get().enhancementFault });
    await saveSetting("anime4kEnabled", enabled);
  },

  setEnhancementFault: (fault: string | null) => {
    // Session state only: the renderer's verdict is not the user's preference, so the
    // stored Setting stays exactly as it was left.
    set({ enhancementFault: fault });
  },

  setAutoSkipOpening: (enabled: boolean) => set({ autoSkipOpening: enabled }),
  setAutoSkipEnding: (enabled: boolean) => set({ autoSkipEnding: enabled }),
  setAutoSkipOpEd: (enabled: boolean) =>
    set({
      autoSkipOpEd: enabled,
      autoSkipOpening: enabled,
      autoSkipEnding: enabled,
    }),
  setAutoplayNext: (enabled: boolean) => set({ autoplayNext: enabled }),

  setQuality: async (quality: VideoQuality) => {
    set({ activeQuality: quality });
    const state = get();
    const episode = state.currentEpisode;
    if (!episode || !state.isPlayerOpen) return;
    try {
      const url = await resolvePlayableUrl(pickEpisodeSource(episode, quality));
      // The session survives the switch: hls.js reloads the tier's playlist under the live
      // element and the position and the paused state are carried over by the session.
      playback.switchUrl(url);
    } catch (error) {
      set({ isPlaying: false, playbackError: asMessage(error) });
    }
  },

  setPreferredQuality: async (quality: VideoQuality) => {
    set({ preferredQuality: quality });
    await saveSetting("preferredQuality", quality);
  },

  setHotkey: async (action: keyof PlayerHotkeysConfig, code: string) => {
    const updated = { ...get().hotkeys, [action]: code };
    set({ hotkeys: updated });
    await saveSetting("hotkeys", updated);
  },

  resetHotkeys: async () => {
    set({ hotkeys: DEFAULT_HOTKEYS });
    await saveSetting("hotkeys", DEFAULT_HOTKEYS);
  },

  initSettings: async () => {
    const settings = await loadSettings();
    set({
      volume: settings.volume,
      isMuted: settings.volume === 0,
      preferredQuality: settings.preferredQuality,
      anime4kPreset: settings.anime4kPreset,
      anime4kEnabled: settings.anime4kEnabled,
      hotkeys: settings.hotkeys,
    });
    // The session is a singleton that outlives the store; hand it the restored Volume now,
    // so a restart does not leave the media element at the default until the user touches it.
    playback.setVolume(settings.volume, settings.volume === 0);
  },

  playNextEpisode: async () => {
    const release = get().currentRelease;
    const current = get().currentEpisode;
    if (!release || !current || !release.episodes.length) return;

    const idx = release.episodes.findIndex((e) => e.id === current.id);
    if (idx >= 0 && idx + 1 < release.episodes.length) {
      const nextEp = release.episodes[idx + 1];
      await get().openPlayer(release, nextEp, 0);
    }
  },

  playPrevEpisode: async () => {
    const release = get().currentRelease;
    const current = get().currentEpisode;
    if (!release || !current || !release.episodes.length) return;

    const idx = release.episodes.findIndex((e) => e.id === current.id);
    if (idx > 0) {
      const prevEp = release.episodes[idx - 1];
      await get().openPlayer(release, prevEp, 0);
    }
  },

  setDrawerOpen: (open: boolean) => set({ isDrawerOpen: open }),
  setSettingsOpen: (open: boolean) => set({ isSettingsOpen: open }),

  updateTime: (time: number, duration: number) => {
    const state = get();
    set({
      currentTime: time,
      duration: duration > 0 ? duration : state.duration,
    });

    if (state.autoplayNext && duration > 0 && time >= duration - 1.5) {
      get().playNextEpisode();
    }
  },
}));
