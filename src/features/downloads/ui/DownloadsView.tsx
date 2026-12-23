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
  X,
} from "lucide-react";
import { type ReactNode, useEffect, useMemo } from "react";
import { useCatalogStore } from "@/features/catalog";
import { usePlayerStore } from "@/features/player";
import { type DownloadRequest, downloadRequestOf } from "@/shared/lib/downloadRequest";
import { offlineOf, qualityOf } from "@/shared/lib/episode";
import { useShellStore } from "@/shared/lib/shell";
import { formatBytes } from "@/shared/lib/utils";
import { watchedEpisodeIdsByRelease } from "@/shared/lib/watchProgress";
import type {
  DownloadedEpisodeMeta,
  DownloadProgressEvent,
  EpisodeItem,
  Release,
} from "@/shared/types";
import { Button } from "@/shared/ui/button";
import { type MediaBadgeItem, MediaRow } from "@/shared/ui/media-row";
import { Poster } from "@/shared/ui/poster";
import { useDownloadStore } from "../state/downloadStore";

const NO_WATCHED_EPISODES: ReadonlySet<string> = new Set();

/** One icon-only row action: the shared geometry, focus ring and the tone of its hover. */
function RowAction({
  label,
  title,
  onClick,
  hoverClassName = "hover:bg-white/10 hover:text-foreground",
  children,
}: {
  label: string;
  title: string;
  onClick: () => void;
  hoverClassName?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={title}
      onClick={onClick}
      className={`flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors duration-[var(--motion-hover)] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-accent ${hoverClassName}`}
    >
      {children}
    </button>
  );
}

function DownloadedEpisodeRow({
  meta,
  release,
  isWatched,
  request,
  progress,
  onPlay,
  onDelete,
  onRetry,
  onCancel,
}: {
  meta: DownloadedEpisodeMeta;
  release: Release | null;
  isWatched: boolean;
  request: DownloadRequest | null;
  progress: DownloadProgressEvent | undefined;
  onPlay: (meta: DownloadedEpisodeMeta, release: Release | null) => void;
  onDelete: (episodeId: string) => void;
  onRetry: (meta: DownloadedEpisodeMeta, request: DownloadRequest | null) => void;
  onCancel: (episodeId: string) => void;
}) {
  const isCompleted = meta.download_status === "COMPLETED";
  // A row the startup pass reconciled after its download died with the process (issue #78): it is
  // indexed but has no playlist, so it must not read as a series ready to watch offline.
  const isInterrupted = meta.download_status === "FAILED" && !isCompleted;
  const isDownloading = progress?.status === "DOWNLOADING";
  const percent = Math.min(100, Math.max(0, Math.round(progress?.percent ?? 0)));

  const badges: MediaBadgeItem[] = [{ label: qualityOf(meta.quality), tone: "neutral" }];
  if (isInterrupted) badges.push({ label: "Не завершено", tone: "warning" });
  if (isWatched) badges.push({ label: "Просмотрен", tone: "success", icon: CheckCircle2 });

  return (
    <MediaRow
      media={
        <button
          type="button"
          aria-label={`Смотреть эпизод ${meta.episode_ordinal}`}
          onClick={() => isCompleted && onPlay(meta, release)}
          disabled={!isCompleted}
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-colors duration-[var(--motion-hover)] ${
            isCompleted
              ? "cursor-pointer border-accent/40 bg-accent/15 text-accent-soft hover:bg-accent hover:text-accent-foreground"
              : "cursor-not-allowed border-border bg-white/5 text-faint"
          }`}
        >
          {isInterrupted ? (
            <AlertTriangle className="h-4 w-4" />
          ) : (
            <Play className="h-4 w-4 fill-current ml-0.5" />
          )}
        </button>
      }
      title={`Эпизод ${meta.episode_ordinal}`}
      badges={badges}
      meta={
        <>
          <span>Размер: {formatBytes(meta.file_size)}</span>
          {meta.opening_start != null && meta.opening_stop != null && (
            <span>• Таймкоды сохранены</span>
          )}
          {isInterrupted && (
            <span className="text-amber-400/90">
              • Загрузка прервана, серия не готова к офлайну
            </span>
          )}
          {isDownloading && <span className="text-accent-soft">• Загрузка: {percent}%</span>}
          {isCompleted && <span className="text-emerald-400/90">• Готово</span>}
        </>
      }
      actions={
        <>
          {isDownloading && (
            <RowAction
              label={`Отменить загрузку эпизода ${meta.episode_ordinal}`}
              title="Отменить загрузку"
              onClick={() => onCancel(meta.episode_id)}
            >
              <X className="h-4 w-4" />
            </RowAction>
          )}
          {isInterrupted && (
            <RowAction
              label={`Скачать заново эпизод ${meta.episode_ordinal}`}
              title="Скачать заново"
              onClick={() => onRetry(meta, request)}
              hoverClassName="hover:bg-accent/10 hover:text-accent-soft"
            >
              <RotateCcw className="h-4 w-4" />
            </RowAction>
          )}
          <RowAction
            label="Удалить файл эпизода"
            title="Удалить эпизод с диска"
            onClick={() => onDelete(meta.episode_id)}
            hoverClassName="hover:bg-crimson/10 hover:text-highlight"
          >
            <Trash2 className="h-4 w-4" />
          </RowAction>
        </>
      }
      className="rounded-lg border border-border bg-surface/40 p-3 transition-colors duration-[var(--motion-hover)] hover:border-white/15 hover:bg-white/[0.04]"
    >
      {isDownloading && (
        <div
          role="progressbar"
          aria-label={`Загрузка эпизода ${meta.episode_ordinal}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="mt-2 h-1 w-full max-w-80 overflow-hidden rounded-full bg-white/10"
        >
          <div
            className="h-full origin-left rounded-full bg-linear-to-r from-accent to-accent-soft transition-transform duration-[var(--motion-hover)] ease-linear motion-reduce:transition-none"
            style={{ transform: `scaleX(${percent / 100})` }}
          />
        </div>
      )}
    </MediaRow>
  );
}

function DownloadedReleaseCard({
  releaseId,
  items,
  release,
  watchedEpIds,
  activeDownloads,
  onPlay,
  onDelete,
  onOpenFolder,
  onRetry,
  onCancel,
}: {
  releaseId: number;
  items: DownloadedEpisodeMeta[];
  release: Release | null;
  watchedEpIds: ReadonlySet<string>;
  activeDownloads: Record<string, DownloadProgressEvent>;
  onPlay: (meta: DownloadedEpisodeMeta, release: Release | null) => void;
  onDelete: (episodeId: string) => void;
  onOpenFolder: (releaseId: number) => void;
  onRetry: (meta: DownloadedEpisodeMeta, request: DownloadRequest | null) => void;
  onCancel: (episodeId: string) => void;
}) {
  const preferredQuality = usePlayerStore((s) => s.preferredQuality);
  const title = release?.name?.main || `Аниме #${releaseId}`;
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
    <div className="rounded-lg border border-border bg-surface/40 p-4 sm:p-5">
      <MediaRow
        media={
          <div className="h-14 w-11 overflow-hidden rounded border border-border bg-black/40">
            <Poster source={release} size="row" alt={title} />
          </div>
        }
        title={title}
        titleAs="h2"
        titleClassName="text-sm font-semibold"
        meta={
          <>
            <span className="flex items-center gap-1">
              <Film className="h-3.5 w-3.5 text-accent-soft" aria-hidden="true" />
              {completed.length} эп.
            </span>
            <span>•</span>
            <span className="flex items-center gap-1">
              <HardDrive className="h-3.5 w-3.5 text-faint" aria-hidden="true" />
              {formatBytes(totalSize)}
            </span>
          </>
        }
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => onOpenFolder(releaseId)}
            className="gap-1.5 text-xs"
          >
            <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Папка аниме</span>
          </Button>
        }
        className="flex-col items-start gap-4 border-b border-border pb-4 sm:flex-row sm:items-center"
      />

      <div className="mt-3.5 space-y-2">
        {items.map((epMeta) => (
          <DownloadedEpisodeRow
            key={epMeta.episode_id}
            meta={epMeta}
            release={release}
            isWatched={watchedEpIds.has(epMeta.episode_id)}
            request={requestFor(epMeta.episode_id)}
            progress={activeDownloads[epMeta.episode_id]}
            onPlay={onPlay}
            onDelete={onDelete}
            onRetry={onRetry}
            onCancel={onCancel}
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
    activeDownloads,
    fetchDownloadedEpisodes,
    deleteDownloadedEpisode,
    openDownloadsFolder,
    retryDownload,
    cancelDownload,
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
    <div className="mx-auto max-w-7xl px-6 py-6 pb-20">
      {/* Top Banner */}
      <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-foreground">Загрузки</h1>
          <p className="mt-1 text-xs text-muted-foreground">
            {completedEpisodes.length} серий • {formatBytes(totalSize)} на диске
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Button
            variant="outline"
            size="sm"
            onClick={() => openDownloadsFolder()}
            className="gap-2"
          >
            <FolderOpen className="h-4 w-4" aria-hidden="true" />
            <span>Открыть папку загрузок</span>
          </Button>
        </div>
      </div>

      {/* Content / Groups */}
      {groupedByRelease.size === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border bg-surface/40 px-6 py-24 text-center">
          <FolderDown className="mb-3 h-8 w-8 text-faint" aria-hidden="true" />
          <h2 className="text-sm font-medium text-foreground">Нет скачанных серий</h2>
          <p className="mb-6 mt-1 max-w-sm text-xs text-muted-foreground">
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
              activeDownloads={activeDownloads}
              onPlay={handlePlayOffline}
              onDelete={deleteDownloadedEpisode}
              onOpenFolder={openDownloadsFolder}
              onRetry={handleRetry}
              onCancel={cancelDownload}
            />
          ))}
        </div>
      )}
    </div>
  );
}
