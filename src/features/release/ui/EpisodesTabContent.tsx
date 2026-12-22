import { CheckCircle2, Download } from "lucide-react";
import { historyEntryFor, historyIsCompleted, watchedEpisodeIds } from "@/shared/lib/watchProgress";
import type { EpisodeItem, HistoryItem, ImageSource } from "@/shared/types";
import { Button } from "@/shared/ui/button";
import { EpisodeCard } from "./EpisodeCard";

interface EpisodesTabContentProps {
  episodes?: EpisodeItem[];
  releaseId: number;
  fallbackSource?: ImageSource | null;
  history: HistoryItem[];
  downloadingEpIds: Record<string, boolean>;
  isDownloadingAll: boolean;
  onPlay: (ep: EpisodeItem) => void;
  onToggleWatched: (episode: EpisodeItem, completed: boolean) => void;
  onDownload: (ep: EpisodeItem) => void;
  onDownloadAll: () => void;
}

export function EpisodesTabContent({
  episodes,
  releaseId,
  fallbackSource,
  history,
  downloadingEpIds,
  isDownloadingAll,
  onPlay,
  onToggleWatched,
  onDownload,
  onDownloadAll,
}: EpisodesTabContentProps) {
  if (!episodes || episodes.length === 0) {
    return (
      <div className="flex h-32 items-center justify-center rounded-xl border border-dashed border-white/10 bg-[#12131A]/50 text-xs text-slate-400">
        Список эпизодов пуст или еще загружается
      </div>
    );
  }

  const watchedIds = watchedEpisodeIds(history, releaseId);
  const watchedCount = episodes.filter((episode) => watchedIds.has(episode.id)).length;

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-400">
          <span>Всего эпизодов: {episodes.length}</span>
          {watchedCount > 0 && (
            <>
              <span>•</span>
              <span className="flex items-center gap-1 text-emerald-400 font-semibold">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>
                  Просмотрено: {watchedCount} из {episodes.length}
                </span>
              </span>
            </>
          )}
        </div>
        <Button
          variant="ghost"
          size="sm"
          disabled={isDownloadingAll}
          onClick={onDownloadAll}
          className="gap-2 text-xs text-sky-400 hover:text-sky-300 hover:bg-sky-500/10 cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" />
          <span>{isDownloadingAll ? "Загрузка..." : "Скачать все"}</span>
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
        {episodes.map((episode) => {
          const episodeHistory = historyEntryFor(history, releaseId, episode.id);
          const isWatched = episodeHistory ? historyIsCompleted(episodeHistory) : false;
          return (
            <EpisodeCard
              key={episode.id}
              ep={episode}
              fallbackSource={fallbackSource}
              isWatched={isWatched}
              isDownloading={!!downloadingEpIds[episode.id]}
              onPlay={() => onPlay(episode)}
              onToggleWatched={() => onToggleWatched(episode, !isWatched)}
              onDownload={() => onDownload(episode)}
            />
          );
        })}
      </div>
    </div>
  );
}
