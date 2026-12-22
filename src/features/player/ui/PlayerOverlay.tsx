import { useCallback, useEffect, useMemo } from "react";
import { useCatalogStore } from "@/features/catalog";
import { watchedEpisodeIds } from "@/shared/lib/watchProgress";
import type { EpisodeItem, Release } from "@/shared/types";
import { usePlayerControllers } from "../hooks/usePlayerControllers";
import { useAutoHide, useFullscreen } from "../hooks/usePlayerOverlayState";
import { useEnhancement } from "../renderer/useEnhancement";
import { usePlayerStore } from "../state/playerStore";
import { useIsPlaying } from "../state/playerTransport";
import { usePlayerUiStore } from "../state/playerUiStore";
import { EpisodeDrawer } from "./EpisodeDrawer";
import { PlayerBottomBar } from "./PlayerBottomBar";
import { PlayerSkipToasts } from "./PlayerSkipToasts";
import { PlayerTopBar } from "./PlayerTopBar";
import { PlayerVideoViewport } from "./PlayerVideoViewport";

interface PlayerOverlayProps {
  release: Release;
  episode: EpisodeItem;
  onBack: () => void;
  onGoToRelease: () => void;
}

export function PlayerOverlay({ release, episode, onBack, onGoToRelease }: PlayerOverlayProps) {
  const history = useCatalogStore((state) => state.history);
  const isPlaying = useIsPlaying();
  const playbackError = usePlayerStore((state) => state.playbackError);
  const anime4kPreset = usePlayerStore((state) => state.anime4kPreset);
  const autoSkipOpEd = usePlayerStore((state) => state.autoSkipOpEd);
  const playEpisode = usePlayerStore((state) => state.playEpisode);
  const { active: isEnhancementActive } = useEnhancement();

  const isDrawerOpen = usePlayerUiStore((state) => state.isDrawerOpen);
  const { isVisible, handleUserActivity } = useAutoHide(isPlaying, isDrawerOpen);
  const { isFullscreen, toggleFullscreen, exitFullscreen, exitFullscreenSideEffect } =
    useFullscreen();

  const handleBack = useCallback(async () => {
    await exitFullscreen();
    onBack();
  }, [exitFullscreen, onBack]);

  const handleGoToRelease = useCallback(async () => {
    await exitFullscreen();
    onGoToRelease();
  }, [exitFullscreen, onGoToRelease]);

  useEffect(() => {
    return () => {
      exitFullscreenSideEffect();
    };
  }, [exitFullscreenSideEffect]);

  const {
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
  } = usePlayerControllers({
    release,
    episode,
    onBack: handleBack,
    onUserActivity: handleUserActivity,
    isFullscreen,
    toggleFullscreen,
    exitFullscreen,
  });

  const watchedEpIds = useMemo(() => watchedEpisodeIds(history, release.id), [history, release.id]);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-black select-none font-sans">
      <PlayerVideoViewport
        playbackError={playbackError}
        enhancementActive={isEnhancementActive}
        anime4kPreset={anime4kPreset}
        onTogglePlay={handleTogglePlay}
        onToggleFullscreen={toggleFullscreen}
      />

      <PlayerTopBar isVisible={isVisible} release={release} onBack={handleBack} />

      <PlayerSkipToasts
        autoSkipOpEd={autoSkipOpEd}
        isInsideOpening={isInsideOpening}
        isInsideEnding={isInsideEnding}
        openingStop={episode.opening?.stop}
        endingStop={episode.ending?.stop}
        isAutoplayCountdown={isAutoplayCountdown}
        timeLeft={timeLeft}
        onSeek={handleSeek}
        onNext={handleNext}
      />

      <PlayerBottomBar
        isVisible={isVisible}
        episode={episode}
        hasPrev={hasPrev}
        hasNext={hasNext}
        isFullscreen={isFullscreen}
        onPrev={handlePrev}
        onNext={handleNext}
        onToggleFullscreen={toggleFullscreen}
        onGoToRelease={handleGoToRelease}
      />

      <EpisodeDrawer
        release={release}
        currentEpisode={episode}
        watchedEpIds={watchedEpIds}
        onSelectEpisode={(ep) => playEpisode(release, ep)}
      />
    </div>
  );
}
