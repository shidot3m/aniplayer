import {
  AlertTriangle,
  CheckCircle2,
  Film,
  FolderDown,
  FolderOpen,
  HardDrive,
  Play,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo } from "react";
import { useCatalogStore } from "@/features/catalog";
import { usePlayerStore } from "@/features/player";
import { type DownloadRequest, downloadRequestOf } from "@/shared/lib/downloadRequest";
import { offlineOf, qualityOf } from "@/shared/lib/episode";
import { formatPosterUrl } from "@/shared/lib/releaseUtils";
import { useShellStore } from "@/shared/lib/shell";
import { formatBytes } from "@/shared/lib/utils";
import { watchedEpisodeIdsByRelease } from "@/shared/lib/watchProgress";
import type { DownloadedEpisodeMeta, EpisodeItem, Release } from "@/shared/types";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { useDownloadStore } from "../state/downloadStore";

const NO_WATCHED_EPISODES: ReadonlySet<string> = new Set();

function DownloadedEpisodeRow({
  meta,
  release,
  isWatched,
  request,
  onPlay,
  onDelete,
  onRetry,
}: {
  meta: DownloadedEpisodeMeta;
  release: Release | null;
  isWatched: boolean;
  request: DownloadRequest | null;
  onPlay: (meta: DownloadedEpisodeMeta, release: Release | null) => void;
  onDelete: (episodeId: string) => void;
  onRetry: (meta: DownloadedEpisodeMeta, request: DownloadRequest | null) => void;
}) {
  const isCompleted = meta.download_status === "COMPLETED";
  // A row the startup pass reconciled after its download died with the process (issue #78): it is
  // indexed but has no playlist, so it must not read as a series ready to watch offline.
  const isInterrupted = meta.download_status === "FAILED" && !isCompleted;

  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-white/5 bg-white/[0.02] p-3 transition-colors hover:border-white/15 hover:bg-white/[0.05]">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          aria-label={`Смотреть эпизод ${meta.episode_ordinal}`}
          onClick={() => isCompleted && onPlay(meta, release)}
          disabled={!isCompleted}
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-all ${
            isCompleted
              ? "border-rose-500/40 bg-rose-600/20 text-rose-400 hover:scale-105 hover:bg-rose-600 hover:text-white cursor-pointer"
              : "border-white/10 bg-white/5 text-slate-500 cursor-not-allowed"
          }`}
        >
          {isInterrupted ? (
            <AlertTriangle className="h-4 w-4" />
          ) : (
            <Play className="h-4 w-4 fill-current ml-0.5" />
          )}
        </button>

        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-white truncate">
              Эпизод {meta.episode_ordinal}
            </span>
            <Badge variant="secondary" className="text-[10px] py-0 px-1.5 h-4">
              {qualityOf(meta.quality)}
            </Badge>
            {isInterrupted && (
              <Badge
                variant="outline"
                className="border-amber-500/40 text-amber-400 text-[10px] py-0 px-1.5 h-4 flex items-center gap-1"
              >
                <span>Не завершено</span>
              </Badge>
            )}
            {isWatched && (
              <Badge
                variant="outline"
                className="border-emerald-500/30 text-emerald-400 text-[10px] py-0 px-1.5 h-4 flex items-center gap-1"
              >
                <CheckCircle2 className="h-2.5 w-2.5" />
                <span>Просмотрен</span>
              </Badge>
            )}
          </div>
          <div className="mt-0.5 flex items-center gap-3 text-xs text-slate-400">
            <span>Размер: {formatBytes(meta.file_size)}</span>
            {meta.opening_start != null && meta.opening_stop != null && (
              <span>• Таймкоды сохранены</span>
            )}
            {isInterrupted && (
              <span className="text-amber-400/90">
                • Загрузка прервана, серия не готова к офлайну
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {isInterrupted && (
          <button
            type="button"
            aria-label={`Скачать заново эпизод ${meta.episode_ordinal}`}
            onClick={() => onRetry(meta, request)}
            title="Скачать заново"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        )}
        <button
          type="button"
          aria-label="Удалить файл эпизода"
          onClick={() => onDelete(meta.episode_id)}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
          title="Удалить эпизод с диска"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

function DownloadedReleaseCard({
  releaseId,
  items,
  release,
  watchedEpIds,
  onPlay,
  onDelete,
  onOpenFolder,
  onRetry,
}: {
  releaseId: number;
  items: DownloadedEpisodeMeta[];
  release: Release | null;
  watchedEpIds: ReadonlySet<string>;
  onPlay: (meta: DownloadedEpisodeMeta, release: Release | null) => void;
  onDelete: (episodeId: string) => void;
  onOpenFolder: (releaseId: number) => void;
  onRetry: (meta: DownloadedEpisodeMeta, request: DownloadRequest | null) => void;
}) {
  const preferredQuality = usePlayerStore((s) => s.preferredQuality);
  const title = release?.name?.main || `Аниме #${releaseId}`;
  const poster = formatPosterUrl(
    release?.poster?.src ||
      release?.poster?.preview ||
      release?.poster?.optimized?.src ||
      release?.poster?.optimized?.preview ||
      release?.poster?.thumbnail,
  );
  // Only completed episodes count as offline: an interrupted download is indexed but has no
  // playlist, and the header must not present it as a series ready to watch (issue #78).
  const completed = items.filter((item) => item.download_status === "COMPLETED");
  const totalSize = completed.reduce((acc, curr) => acc + curr.file_size, 0);
  // The catalog is the only source of the HLS stream a retry needs; the database stores the
  // downloaded file, not the online source. A row with no catalog Episode has no request at
  // all, and the widget reports that instead of starting a doomed download.
  const requestFor = (episodeId: string): DownloadRequest | null => {
    const ep = release?.episodes?.find((e) => e.id === episodeId);
    return ep ? downloadRequestOf({ id: releaseId }, ep, preferredQuality) : null;
  };

  return (
    <div className="rounded-2xl border border-white/10 bg-[#12131A] p-5 shadow-xl transition-all">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-white/10">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-14 w-11 shrink-0 overflow-hidden rounded-lg bg-black/40 border border-white/10">
            {poster ? (
              <img src={poster} alt={title} className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-[10px] text-slate-500">
                N/A
              </div>
            )}
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-bold text-white truncate">{title}</h3>
            <div className="mt-0.5 flex flex-wrap items-center gap-3 text-xs text-slate-400">
              <span className="flex items-center gap-1">
                <Film className="h-3.5 w-3.5 text-rose-400" />
                {completed.length} эп.
              </span>
              <span>•</span>
              <span className="flex items-center gap-1">
                <HardDrive className="h-3.5 w-3.5 text-slate-400" />
                {formatBytes(totalSize)}
              </span>
            </div>
          </div>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => onOpenFolder(releaseId)}
          className="gap-1.5 text-xs border-white/10 hover:border-white/20 text-slate-300 hover:text-white"
        >
          <FolderOpen className="h-3.5 w-3.5" />
          <span>Папка аниме</span>
        </Button>
      </div>

      <div className="mt-3.5 space-y-2">
        {items.map((epMeta) => (
          <DownloadedEpisodeRow
            key={epMeta.episode_id}
            meta={epMeta}
            release={release}
            isWatched={watchedEpIds.has(epMeta.episode_id)}
            request={requestFor(epMeta.episode_id)}
            onPlay={onPlay}
            onDelete={onDelete}
            onRetry={onRetry}
          />
        ))}
      </div>
    </div>
  );
}

function buildOfflineEpisodes(metas: DownloadedEpisodeMeta[]): EpisodeItem[] {
  return metas
    .filter((meta) => meta.download_status === "COMPLETED")
    .slice()
    .sort((a, b) => a.episode_ordinal - b.episode_ordinal)
    .map(offlineOf);
}

export function DownloadsView() {
  const { latestReleases, bookmarks, history } = useCatalogStore();
  const watchedByRelease = useMemo(() => watchedEpisodeIdsByRelease(history), [history]);
  const { showScreen } = useShellStore();
  const {
    downloadedEpisodes,
    fetchDownloadedEpisodes,
    deleteDownloadedEpisode,
    openDownloadsFolder,
    retryDownload,
  } = useDownloadStore();
  const { openPlayer } = usePlayerStore();

  useEffect(() => {
    fetchDownloadedEpisodes();
  }, [fetchDownloadedEpisodes]);

  // Group downloaded episodes by release ID
  const groupedByRelease = useMemo(() => {
    const map = new Map<number, DownloadedEpisodeMeta[]>();
    for (const ep of downloadedEpisodes) {
      const list = map.get(ep.release_id) || [];
      list.push(ep);
      map.set(ep.release_id, list);
    }
    return map;
  }, [downloadedEpisodes]);

  // The headline counts only episodes that are actually offline: an interrupted download is
  // indexed but not playable, and must not inflate «N серий • X на диске» (issue #78).
  const completedEpisodes = downloadedEpisodes.filter((ep) => ep.download_status === "COMPLETED");
  const totalSize = completedEpisodes.reduce((acc, curr) => acc + curr.file_size, 0);

  // Cached release finder
  const findRelease = (releaseId: number): Release | null => {
    const inLatest = latestReleases.find((r) => r.id === releaseId);
    if (inLatest) return inLatest;
    for (const list of Object.values(bookmarks)) {
      const inBm = list.find((b) => b.release_id === releaseId);
      if (inBm?.release_data_json) {
        try {
          return JSON.parse(inBm.release_data_json);
        } catch (_e) {
          // ignore
        }
      }
    }
    return null;
  };

  const handlePlayOffline = (meta: DownloadedEpisodeMeta, foundRel: Release | null) => {
    const offlineEpisodes = buildOfflineEpisodes(groupedByRelease.get(meta.release_id) || [meta]);
    const currentEpisode = offlineEpisodes.find((episode) => episode.id === meta.episode_id);
    if (!currentEpisode) return;

    const fallbackRelease: Release = {
      ...(foundRel || {
        id: meta.release_id,
        name: { main: `Аниме #${meta.release_id}` },
      }),
      episodes: offlineEpisodes,
    };

    openPlayer(fallbackRelease, currentEpisode);
  };

  const handleRetry = (meta: DownloadedEpisodeMeta, request: DownloadRequest | null) => {
    void retryDownload(meta, request);
  };

  return (
    <div className="mx-auto max-w-7xl px-6 py-8">
      {/* Top Banner */}
      <div className="mb-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2.5">
            <FolderDown className="h-6 w-6 text-rose-500" />
            <span>Скачанные аниме</span>
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Офлайн-библиотека • {completedEpisodes.length} серий • {formatBytes(totalSize)} на диске
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Button
            variant="outline"
            size="sm"
            onClick={() => openDownloadsFolder()}
            className="gap-2 border-white/10 hover:border-white/20 text-slate-300 hover:text-white"
          >
            <FolderOpen className="h-4 w-4 text-rose-400" />
            <span>Открыть папку загрузок</span>
          </Button>
        </div>
      </div>

      {/* Content / Groups */}
      {groupedByRelease.size === 0 ? (
        <div className="flex flex-col items-center justify-center py-24 text-center rounded-2xl border border-white/5 bg-white/[0.02]">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white/5 text-slate-500 mb-4">
            <FolderDown className="h-8 w-8" />
          </div>
          <h3 className="text-base font-bold text-white mb-1">Нет скачанных серий</h3>
          <p className="text-xs text-slate-400 max-w-sm mb-6">
            Вы можете скачивать серии для просмотра без подключения к интернету на странице аниме.
          </p>
          <Button onClick={() => showScreen("home")} className="gap-2">
            <span>Перейти в каталог</span>
          </Button>
        </div>
      ) : (
        <div className="space-y-6">
          {Array.from(groupedByRelease.entries()).map(([releaseId, items]) => (
            <DownloadedReleaseCard
              key={releaseId}
              releaseId={releaseId}
              items={items}
              release={findRelease(releaseId)}
              watchedEpIds={watchedByRelease.get(releaseId) ?? NO_WATCHED_EPISODES}
              onPlay={handlePlayOffline}
              onDelete={deleteDownloadedEpisode}
              onOpenFolder={openDownloadsFolder}
              onRetry={handleRetry}
            />
          ))}
        </div>
      )}
    </div>
  );
}
