import { CheckCircle2, Play, X } from "lucide-react";
import { formatTime } from "@/shared/lib/utils";
import type { EpisodeItem, Release } from "@/shared/types";
import { MediaRow } from "@/shared/ui/media-row";
import { Poster } from "@/shared/ui/poster";
import { usePlayerUiStore } from "../state/playerUiStore";

interface EpisodeDrawerProps {
  release: Release;
  currentEpisode: EpisodeItem;
  watchedEpIds: Set<string>;
  onSelectEpisode: (ep: EpisodeItem) => void;
}

export function EpisodeDrawer({
  release,
  currentEpisode,
  watchedEpIds,
  onSelectEpisode,
}: EpisodeDrawerProps) {
  const isOpen = usePlayerUiStore((state) => state.isDrawerOpen);
  const setDrawerOpen = usePlayerUiStore((state) => state.setDrawerOpen);

  if (!isOpen) return null;

  const close = () => setDrawerOpen(false);

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Закрыть список эпизодов"
        onClick={close}
        className="fixed inset-0 bg-black/60 backdrop-blur-xs cursor-default"
      />

      {/* Drawer Body */}
      <div className="relative z-50 flex h-full w-80 md:w-96 flex-col border-l border-white/10 bg-[#12131A]/95 p-5 shadow-2xl backdrop-blur-md">
        <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
          <div>
            <h3 className="text-sm font-bold text-white">Список эпизодов</h3>
            <span className="text-xs text-slate-400">Всего: {release.episodes?.length || 0}</span>
          </div>
          <button
            type="button"
            aria-label="Закрыть окно"
            onClick={close}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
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
                      <div className="absolute inset-0 flex items-center justify-center bg-black/40 text-rose-400">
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
                    <span className="text-[10px] text-slate-400">{formatTime(ep.duration)}</span>
                  ) : undefined
                }
                onClick={() => {
                  onSelectEpisode(ep);
                  close();
                }}
                ariaLabel={`Эпизод ${ep.ordinal}${ep.name ? `: ${ep.name}` : ""}`}
                isCurrent={isCurrent}
                className={`w-full rounded-xl p-2.5 text-left transition-all ${
                  isCurrent
                    ? "bg-rose-600/20 border border-rose-500/40 text-white"
                    : "hover:bg-white/5 text-slate-300 border border-transparent"
                }`}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
