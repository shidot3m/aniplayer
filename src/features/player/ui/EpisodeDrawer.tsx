import { CheckCircle2, Play, X } from "lucide-react";
import { formatTime } from "@/shared/lib/utils";
import type { EpisodeItem, Release } from "@/shared/types";
import { MediaRow } from "@/shared/ui/media-row";
import { Poster } from "@/shared/ui/poster";

interface EpisodeDrawerProps {
  release: Release;
  currentEpisode: EpisodeItem;
  watchedEpIds: Set<string>;
  onSelectEpisode: (ep: EpisodeItem) => void;
  onClose: () => void;
}

/**
 * The Episode list surface. `PlayerPanels` anchors it above the seek island, so it is a
 * glass panel rather than a full-height side sheet and never covers the timeline.
 */
export function EpisodeDrawer({
  release,
  currentEpisode,
  watchedEpIds,
  onSelectEpisode,
  onClose,
}: EpisodeDrawerProps) {
  return (
    <div
      role="dialog"
      aria-label="Список эпизодов"
      className="glass flex max-h-[min(60vh,30rem)] w-[min(24rem,calc(100vw-3rem))] flex-col rounded-2xl p-4"
    >
      <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-3">
        <div>
          <h3 className="text-sm font-bold text-foreground">Список эпизодов</h3>
          <span className="text-xs text-muted-foreground">
            Всего: {release.episodes?.length || 0}
          </span>
        </div>
        <button
          type="button"
          aria-label="Закрыть окно"
          onClick={onClose}
          className="cursor-pointer rounded-lg p-1.5 text-muted-foreground transition-colors duration-[var(--motion-hover)] hover:bg-white/10 hover:text-white focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-accent"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Episodes Scroll List */}
      <div className="flex-1 space-y-2 overflow-y-auto pr-1">
        {release.episodes?.map((ep) => {
          const isCurrent = ep.id === currentEpisode.id;
          const isWatched = watchedEpIds.has(ep.id);

          return (
            <MediaRow
              key={ep.id}
              media={
                <div className="relative h-14 w-24 overflow-hidden rounded-lg bg-black/40">
                  <Poster source={ep} fallback={release.poster} size="row" alt="" />

                  {isCurrent && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/40 text-highlight">
                      <Play className="h-5 w-5 fill-current" />
                    </div>
                  )}

                  {isWatched && !isCurrent && (
                    <div className="absolute right-1 top-1 rounded bg-black/70 p-0.5 text-emerald-400">
                      <CheckCircle2 className="h-3 w-3" />
                    </div>
                  )}
                </div>
              }
              title={`Эпизод ${ep.ordinal}`}
              titleClassName="text-xs"
              meta={
                <span className="truncate text-[11px]">{ep.name || `Эпизод ${ep.ordinal}`}</span>
              }
              actions={
                ep.duration ? (
                  <span className="text-[10px] text-muted-foreground">
                    {formatTime(ep.duration)}
                  </span>
                ) : undefined
              }
              onClick={() => onSelectEpisode(ep)}
              ariaLabel={`Эпизод ${ep.ordinal}${ep.name ? `: ${ep.name}` : ""}`}
              isCurrent={isCurrent}
              className={`w-full rounded-xl p-2.5 text-left transition-colors duration-[var(--motion-hover)] ${
                isCurrent
                  ? "border border-highlight/40 bg-crimson/20 text-white"
                  : "border border-transparent text-muted-foreground hover:bg-white/5"
              }`}
            />
          );
        })}
      </div>
    </div>
  );
}
