import { formatTime } from "@/shared/lib/utils";
import type { EpisodeItem } from "@/shared/types";
import { seekTo, useCurrentTime, useDuration } from "../state/playerTransport";
import { ControlsBar } from "./ControlsBar";
import { SeekBar } from "./SeekBar";

export interface PlayerBottomBarProps {
  isVisible: boolean;
  episode: EpisodeItem;
  hasPrev: boolean;
  hasNext: boolean;
  isFullscreen: boolean;
  onPrev: () => void;
  onNext: () => void;
  onToggleFullscreen: () => void;
  onGoToRelease: () => void;
}

export function PlayerBottomBar({
  isVisible,
  episode,
  hasPrev,
  hasNext,
  isFullscreen,
  onPrev,
  onNext,
  onToggleFullscreen,
  onGoToRelease,
}: PlayerBottomBarProps) {
  const currentTime = useCurrentTime();
  const duration = useDuration();

  return (
    <div
      className={`absolute bottom-0 left-0 right-0 z-30 bg-linear-to-t/srgb from-black/90 via-black/60 to-transparent px-6 pb-6 pt-12 transition-opacity duration-300 ${
        isVisible ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
      }`}
    >
      <div className="mb-2 flex items-center justify-between text-xs font-semibold text-slate-200">
        <div
          data-testid="player-episode-badge-above-timeline"
          className="flex items-center gap-2 rounded-lg bg-black/40 px-2.5 py-1 text-xs text-rose-400 backdrop-blur-sm"
        >
          <span>Эпизод {episode.ordinal}</span>
          {episode.name && (
            <span className="text-slate-400 font-normal truncate max-w-xs">— {episode.name}</span>
          )}
        </div>

        <div
          data-testid="player-timecodes-above-timeline"
          className="rounded-lg bg-black/40 px-2.5 py-1 text-xs text-slate-300 backdrop-blur-sm"
        >
          <span>{formatTime(currentTime)}</span>
          <span className="text-slate-500 mx-1">/</span>
          <span>{formatTime(duration)}</span>
        </div>
      </div>

      <div className="mb-3">
        <SeekBar
          currentTime={currentTime}
          duration={duration}
          opening={episode.opening}
          ending={episode.ending}
          onSeek={seekTo}
        />
      </div>

      <ControlsBar
        hasPrev={hasPrev}
        hasNext={hasNext}
        isFullscreen={isFullscreen}
        onPrev={onPrev}
        onNext={onNext}
        onToggleFullscreen={onToggleFullscreen}
        onGoToRelease={onGoToRelease}
      />
    </div>
  );
}
