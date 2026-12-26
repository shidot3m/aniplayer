import {
  ArrowLeft,
  ListVideo,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from "lucide-react";
import { formatTime } from "@/shared/lib/utils";
import type { EpisodeItem, Release } from "@/shared/types";
import { Slider } from "@/shared/ui/slider";
import {
  previewVolume,
  setVolume,
  toggleMute,
  togglePlay,
  useCurrentTime,
  useDuration,
  useIsMuted,
  useIsPlaying,
  useVolume,
} from "../state/playerTransport";
import { useIsChromePanelOpen, usePlayerUiStore } from "../state/playerUiStore";
import { PlayerPanels } from "./PlayerPanels";
import { PlayerSkipToasts, type PlayerToastState } from "./PlayerSkipToasts";
import { SeekBar } from "./SeekBar";
import { SettingsButton } from "./SettingsButton";

export interface PlayerBottomChromeProps {
  bufferedEnd: number;
  isVisible: boolean;
  release: Release;
  episode: EpisodeItem;
  watchedEpIds: Set<string>;
  hasPrev: boolean;
  hasNext: boolean;
  isFullscreen: boolean;
  toast: PlayerToastState;
  onGoToRelease: () => void;
  onPrev: () => void;
  onNext: () => void;
  onToggleFullscreen: () => void;
  onSeek: (pos: number) => void;
  onSelectEpisode: (ep: EpisodeItem) => void;
}

/**
 * The bottom chrome: a full-width seek island above a row of three Control islands
 * (episode navigation, transport, utilities), with the open panel and the toasts growing
 * upward from a zero-height anchor row that sits above the timeline (ADR 0021).
 */
export function PlayerBottomChrome({
  bufferedEnd,
  isVisible,
  release,
  episode,
  watchedEpIds,
  hasPrev,
  hasNext,
  isFullscreen,
  toast,
  onGoToRelease,
  onPrev,
  onNext,
  onToggleFullscreen,
  onSeek,
  onSelectEpisode,
}: PlayerBottomChromeProps) {
  const currentTime = useCurrentTime();
  const duration = useDuration();
  const isPlaying = useIsPlaying();
  const volume = useVolume();
  const isMuted = useIsMuted();
  const isDrawerOpen = usePlayerUiStore((state) => state.isDrawerOpen);
  const isPanelOpen = useIsChromePanelOpen();
  const setDrawerOpen = usePlayerUiStore((state) => state.setDrawerOpen);
  const muted = isMuted || volume === 0;

  return (
    <div
      data-testid="player-bottom-chrome"
      className={`absolute inset-x-0 bottom-0 z-30 px-8 pb-[22px] transition-[opacity,transform] duration-200 ease-out-strong ${
        isVisible
          ? "opacity-100"
          : "pointer-events-none translate-y-1 opacity-0 motion-reduce:translate-y-0"
      }`}
    >
      <div className="relative flex flex-col gap-3">
        {/* Zero-height anchor: panels and toasts bottom-align here, one gap above the seek island. */}
        <div className="relative h-0">
          <PlayerPanels
            release={release}
            currentEpisode={episode}
            watchedEpIds={watchedEpIds}
            onSelectEpisode={onSelectEpisode}
          />
          {!isPanelOpen && (
            <PlayerSkipToasts
              {...toast}
              openingStop={episode.opening?.stop}
              endingStop={episode.ending?.stop}
              onSeek={onSeek}
              onNext={onNext}
            />
          )}
        </div>

        <div data-testid="player-seek-island">
          <div className="flex items-baseline justify-between gap-4">
            <span
              data-testid="player-episode-meta"
              className="truncate text-[11.5px] text-white/80"
            >
              Серия {episode.ordinal}
              {episode.name ? ` · ${episode.name}` : ""}
            </span>
            <span
              data-testid="player-seek-timecodes"
              className="shrink-0 text-[11px] tabular-nums text-white/75"
            >
              {formatTime(currentTime)} / {formatTime(duration || episode.duration || 0)}
            </span>
          </div>
          <SeekBar
            bufferedEnd={bufferedEnd}
            currentTime={currentTime}
            duration={duration}
            opening={episode.opening}
            ending={episode.ending}
            onSeek={onSeek}
          />
        </div>

        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
          <div
            data-testid="player-episode-island"
            className="player-group justify-self-start px-2 py-[5px]"
          >
            <button
              type="button"
              data-testid="player-to-anime-btn"
              onClick={onGoToRelease}
              className="player-action"
            >
              <ArrowLeft className="size-3.5" />К релизу
            </button>
            <button
              type="button"
              data-testid="player-episode-drawer-btn"
              aria-label="Список эпизодов"
              aria-haspopup="dialog"
              aria-expanded={isDrawerOpen}
              title="Список эпизодов"
              onClick={() => setDrawerOpen(!isDrawerOpen)}
              className="player-action"
            >
              <ListVideo className="size-3.5" />
              Список эпизодов
            </button>
          </div>

          <div
            data-testid="player-transport-island"
            className="player-group gap-0.5 px-[7px] py-[5px]"
          >
            <button
              type="button"
              data-testid="player-prev-btn"
              disabled={!hasPrev}
              onClick={onPrev}
              title="Предыдущий эпизод"
              className="flex size-[30px] cursor-pointer items-center justify-center rounded-full text-white/80 transition-colors duration-[var(--motion-hover)] hover:bg-white/10 hover:text-white disabled:pointer-events-none disabled:opacity-30 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-accent"
            >
              <SkipBack className="h-4 w-4 fill-current" />
            </button>

            <button
              type="button"
              data-testid="player-play-pause-btn"
              onClick={togglePlay}
              title={isPlaying ? "Пауза (Space)" : "Воспроизведение (Space)"}
              className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-foreground text-background transition-[transform,background-color] duration-[var(--motion-press)] ease-out-strong hover:bg-white motion-safe:hover:scale-105 active:scale-95 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-accent"
            >
              {isPlaying ? (
                <Pause className="h-5 w-5 fill-current" />
              ) : (
                <Play className="ml-0.5 h-5 w-5 fill-current" />
              )}
            </button>

            <button
              type="button"
              data-testid="player-next-btn"
              disabled={!hasNext}
              onClick={onNext}
              title="Следующий эпизод"
              className="flex size-[30px] cursor-pointer items-center justify-center rounded-full text-white/80 transition-colors duration-[var(--motion-hover)] hover:bg-white/10 hover:text-white disabled:pointer-events-none disabled:opacity-30 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-accent"
            >
              <SkipForward className="h-4 w-4 fill-current" />
            </button>
          </div>

          <div
            data-testid="player-utilities-island"
            className="flex justify-self-end items-center gap-2.5"
          >
            <div className="player-group gap-2.5 px-2 py-[5px]">
              <button
                type="button"
                onClick={toggleMute}
                title={muted ? "Включить звук" : "Без звука"}
                className="cursor-pointer rounded-lg p-1 text-white/80 transition-colors duration-[var(--motion-hover)] hover:text-white focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-accent"
              >
                {muted ? (
                  <VolumeX className="h-4 w-4 text-accent-soft" />
                ) : (
                  <Volume2 className="h-4 w-4" />
                )}
              </button>
              <div className="hidden w-[84px] sm:block">
                <Slider
                  value={volume}
                  min={0}
                  max={100}
                  step={1}
                  ariaLabel="Громкость"
                  onPreview={previewVolume}
                  onChange={setVolume}
                />
              </div>
            </div>
            <div className="player-group gap-px px-[5px] py-1">
              <SettingsButton />

              <button
                type="button"
                data-testid="player-fullscreen-btn"
                onClick={onToggleFullscreen}
                title={isFullscreen ? "Выйти из полноэкранного режима (F)" : "Во весь экран (F)"}
                className="flex size-[30px] cursor-pointer items-center justify-center rounded-xl text-white/80 transition-colors duration-[var(--motion-hover)] hover:bg-white/10 hover:text-white focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-accent"
              >
                {isFullscreen ? (
                  <Minimize2 className="h-4 w-4" />
                ) : (
                  <Maximize2 className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
