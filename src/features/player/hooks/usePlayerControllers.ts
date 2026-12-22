import { useCallback, useEffect, useMemo, useRef } from "react";
import { useCatalogStore } from "@/features/catalog";
import { effectiveDuration, getAvailableQualities } from "@/shared/lib/episode";
import { followingWatchTarget } from "@/shared/lib/watchProgress";
import type { EpisodeItem, Release } from "@/shared/types";
import { usePlaybackEvents } from "../renderer/usePlaybackEvents";
import { usePlayerStore } from "../state/playerStore";
import {
  seekRelative,
  seekTo,
  setVolume,
  toggleMute,
  togglePlay,
  useActiveQuality,
  useCurrentTime,
  useDuration,
  useVolume,
} from "../state/playerTransport";
import { usePlayerHotkeys } from "./usePlayerHotkeys";

interface UsePlayerControllersOptions {
  release: Release;
  episode: EpisodeItem;
  onBack: () => void;
  onUserActivity: () => void;
  isFullscreen: boolean;
  toggleFullscreen: () => void;
  exitFullscreen?: () => void | Promise<void>;
}

export function usePlayerControllers({
  release,
  episode,
  onBack,
  onUserActivity,
  isFullscreen,
  toggleFullscreen,
  exitFullscreen,
}: UsePlayerControllersOptions) {
  const currentTime = useCurrentTime();
  const duration = useDuration();
  const volume = useVolume();
  const activeQuality = useActiveQuality();
  const setQuality = usePlayerStore((state) => state.setQuality);
  const autoSkipOpEd = usePlayerStore((state) => state.autoSkipOpEd);
  const autoplayNext = usePlayerStore((state) => state.autoplayNext);
  const setAnime4kPreset = usePlayerStore((state) => state.setAnime4kPreset);
  const setAnime4kEnabled = usePlayerStore((state) => state.setAnime4kEnabled);
  const playEpisode = usePlayerStore((state) => state.playEpisode);
  const updateTime = usePlayerStore((state) => state.updateTime);
  const orderedEpisodes = useMemo(
    () => [...release.episodes].sort((a, b) => a.ordinal - b.ordinal),
    [release.episodes],
  );
  const currentIndex = orderedEpisodes.findIndex((e) => e.id === episode.id);
  const hasPrev = currentIndex > 0;
  // The selector answers a boolean, so saving watch progress every few seconds does not
  // re-render the overlay unless the next Episode itself changes.
  const hasNext = useCatalogStore(
    (state) =>
      followingWatchTarget(release.episodes, state.history, release.id, episode.id) !== null,
  );

  const availableQualities = useMemo(() => getAvailableQualities(episode), [episode]);

  useEffect(() => {
    if (!availableQualities.includes(activeQuality)) {
      const best = availableQualities[0];
      if (best) {
        setQuality(best);
      }
    }
  }, [availableQualities, activeQuality, setQuality]);

  const handlePrev = useCallback(() => {
    if (hasPrev) playEpisode(release, orderedEpisodes[currentIndex - 1]);
  }, [hasPrev, playEpisode, release, orderedEpisodes, currentIndex]);

  const handleNext = useCallback(() => {
    const target = followingWatchTarget(
      release.episodes,
      useCatalogStore.getState().history,
      release.id,
      episode.id,
    );
    if (target) playEpisode(release, target.episode, target.startPosition);
  }, [playEpisode, release, episode.id]);

  const lastSavedTimeRef = useRef<number>(0);
  const playbackPositionRef = useRef({ currentTime, duration });
  useEffect(() => {
    playbackPositionRef.current = { currentTime, duration };
  }, [currentTime, duration]);

  // `ended` can arrive twice for one Episode (a repeated element event, a seek onto the end).
  // The first one owns the switch; a new Episode clears the mark.
  const advanceStartedFor = useRef<string | null>(null);
  useEffect(() => {
    // A new Episode is a new owner of the advance; reading the id keeps the dependency honest.
    void episode.id;
    advanceStartedFor.current = null;
  }, [episode.id]);
  const saveProgress = useCallback(
    (cur: number, dur: number) => {
      if (dur > 0 && cur >= 0) {
        useCatalogStore.getState().saveWatchProgress(release, episode, cur, dur);
        lastSavedTimeRef.current = cur;
      }
    },
    [release, episode],
  );

  const latestSave = useRef<() => void>(() => {});
  useEffect(() => {
    latestSave.current = () => {
      const position = playbackPositionRef.current;
      saveProgress(position.currentTime, position.duration);
    };
  }, [saveProgress]);

  const handleTimeUpdate = useCallback(
    (cur: number, dur: number) => {
      if (autoSkipOpEd) {
        if (
          episode.opening?.start != null &&
          episode.opening?.stop != null &&
          cur >= episode.opening.start &&
          cur < episode.opening.stop
        ) {
          const target = episode.opening.stop + 0.5;
          seekTo(target);
          return;
        }
        if (
          episode.ending?.start != null &&
          episode.ending?.stop != null &&
          cur >= episode.ending.start &&
          cur < episode.ending.stop
        ) {
          const target = episode.ending.stop + 0.5;
          seekTo(target);
          return;
        }
      }

      updateTime(cur, dur);
      if (Math.abs(cur - lastSavedTimeRef.current) >= 4) {
        saveProgress(cur, dur);
      }
    },
    [autoSkipOpEd, episode, saveProgress, updateTime],
  );

  const handleEnded = useCallback(() => {
    const position = playbackPositionRef.current;
    const duration = effectiveDuration(position.duration);
    saveProgress(duration, duration);
    if (!hasNext || advanceStartedFor.current === episode.id) return;
    advanceStartedFor.current = episode.id;
    handleNext();
  }, [episode.id, handleNext, hasNext, saveProgress]);

  const handleFault = useCallback((message: string) => {
    void usePlayerStore.getState().reportFault(message);
  }, []);

  usePlaybackEvents({
    onTimeUpdate: handleTimeUpdate,
    onEnded: handleEnded,
    onFault: handleFault,
  });

  useEffect(() => {
    // Unmounting is not closing. React remounts this overlay in development, and releasing
    // the session from here would take down the picture the next mount is already playing
    // into (issue #48). The store ends sessions — `closePlayer` on the way out, `reportFault`
    // when playback fails — and this effect only saves progress. Keying the save on
    // `saveProgress` would fire on every Episode switch, so it reaches the latest one
    // through a ref.
    return () => {
      latestSave.current();
    };
  }, []);

  const handleSeek = useCallback((pos: number) => {
    seekTo(pos);
  }, []);

  const handleTogglePlay = useCallback(() => {
    togglePlay();
  }, []);

  const isInsideOpening =
    episode.opening?.start != null &&
    episode.opening?.stop != null &&
    currentTime >= episode.opening.start &&
    currentTime <= episode.opening.stop;

  const isInsideEnding =
    episode.ending?.start != null &&
    episode.ending?.stop != null &&
    currentTime >= episode.ending.start &&
    currentTime <= episode.ending.stop;

  usePlayerHotkeys({
    onUserActivity,
    togglePlay,
    seekRelative,
    seekTo,
    setVolume,
    volume,
    toggleMute,
    toggleFullscreen,
    exitFullscreen,
    isFullscreen,
    onBack,
    isInsideOpening,
    isInsideEnding,
    openingStop: episode.opening?.stop,
    endingStop: episode.ending?.stop,
    onNext: handleNext,
    onPrev: handlePrev,
    setAnime4kPreset,
    setAnime4kEnabled,
  });

  const timeLeft = duration > 0 ? duration - currentTime : 999;
  const isAutoplayCountdown = autoplayNext && hasNext && timeLeft <= 15 && timeLeft > 0;

  return {
    availableQualities,
    hasPrev,
    hasNext,
    handlePrev,
    handleNext,
    handleSeek,
    handleTogglePlay,
    timeLeft,
    isAutoplayCountdown,
    isInsideOpening,
    isInsideEnding,
  };
}
