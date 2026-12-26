import { CheckCircle2, X } from "lucide-react";
import { formatTime } from "@/shared/lib/utils";
import type { EpisodeItem, Release } from "@/shared/types";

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
      className="glass flex max-h-[min(60vh,520px)] w-[300px] flex-col rounded-[12px] bg-background/80"
    >
      <div className="flex items-center justify-between px-[18px] pt-[18px] pb-3">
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
      <div className="min-h-0 overflow-y-auto px-2.5 pb-5">
        {release.episodes?.map((ep) => {
          const isCurrent = ep.id === currentEpisode.id;
          const isWatched = watchedEpIds.has(ep.id);

          return (
            <button
              type="button"
              key={ep.id}
              onClick={() => onSelectEpisode(ep)}
              aria-label={`Эпизод ${ep.ordinal}${ep.name ? `: ${ep.name}` : ""}${isWatched ? ", просмотрено" : ""}`}
              aria-current={isCurrent ? "true" : undefined}
              className="grid w-full cursor-pointer grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-[6px] px-2 py-[9px] text-left text-xs text-foreground/85 transition-colors duration-[180ms] hover:bg-white/5 aria-current:bg-accent/15 aria-current:text-white"
            >
              <span
                className={`text-center tabular-nums ${isCurrent ? "text-accent-soft" : "text-muted-foreground"}`}
              >
                {ep.ordinal}
              </span>
              <span className="truncate">{ep.name || `Серия ${ep.ordinal}`}</span>
              <span className="flex items-center gap-1 text-[10.5px] text-muted-foreground">
                {isWatched && <CheckCircle2 className="size-3 text-accent-soft" />}
                {ep.duration ? formatTime(ep.duration) : null}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
