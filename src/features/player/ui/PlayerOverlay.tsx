import { useCallback, useEffect, useMemo } from "react";
import { useCatalogStore } from "@/features/catalog";
import { watchedEpisodeIds } from "@/shared/lib/watchProgress";
import type { EpisodeItem, Release } from "@/shared/types";
import { usePlayerControllers } from "../hooks/usePlayerControllers";
import { useAutoHide, useFullscreen } from "../hooks/usePlayerOverlayState";
import { useEnhancement } from "../renderer/useEnhancement";
import { usePlayerStore } from "../state/playerStore";
import { useIsPlaying } from "../state/playerTransport";
import { useIsChromePanelOpen, usePlayerUiStore } from "../state/playerUiStore";
import { PlayerBottomChrome } from "./PlayerBottomChrome";
import { PlayerTitleIsland } from "./PlayerTitleIsland";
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

  const isPanelOpen = useIsChromePanelOpen();
  const closeChrome = usePlayerUiStore((state) => state.closeChrome);
  const { isVisible, handleUserActivity } = useAutoHide(isPlaying, isPanelOpen);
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

      {/* Frame scrim: dims the picture, never blurs it, and sits under the chrome so the
          islands stay clickable while a panel is open. */}
      {isPanelOpen && (
        <button
          type="button"
          tabIndex={-1}
          aria-label="Закрыть панель плеера"
          onClick={closeChrome}
          className="fixed inset-0 z-20 cursor-default bg-black/40"
        />
      )}

      <PlayerTitleIsland
        isVisible={isVisible}
        release={release}
        onBack={handleBack}
        onGoToRelease={handleGoToRelease}
      />

      <PlayerBottomChrome
        isVisible={isVisible}
        release={release}
        episode={episode}
        watchedEpIds={watchedEpIds}
        hasPrev={hasPrev}
        hasNext={hasNext}
        isFullscreen={isFullscreen}
        toast={{
          autoSkipOpEd,
          isInsideOpening,
          isInsideEnding,
          isAutoplayCountdown,
          timeLeft,
        }}
        onPrev={handlePrev}
        onNext={handleNext}
        onToggleFullscreen={toggleFullscreen}
        onSeek={handleSeek}
        onSelectEpisode={(ep) => playEpisode(release, ep)}
      />
    </div>
  );
}
