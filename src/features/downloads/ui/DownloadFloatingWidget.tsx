import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FolderDown,
  Loader2,
  X,
} from "lucide-react";
import { useShellStore } from "@/shared/lib/shell";
import { formatBytes } from "@/shared/lib/utils";
import type { DownloadProgressEvent } from "@/shared/types";
import { Badge } from "@/shared/ui/badge";
import { useDownloadStore } from "../state/downloadStore";

const FOCUS_RING = "focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-accent";
const PROGRESS_FILL =
  "h-full w-full origin-left rounded-full transition-transform duration-[var(--motion-hover)] ease-linear motion-reduce:transition-none";

function clampPercent(percent: number): number {
  return Math.min(100, Math.max(0, Math.round(percent)));
}

function DownloadItemRow({
  item,
  onCancel,
  onDismiss,
}: {
  item: DownloadProgressEvent;
  onCancel: (id: string) => void;
  onDismiss: (id: string) => void;
}) {
  const isCompleted = item.status === "COMPLETED";
  const isFailed = item.status === "FAILED";
  const isDownloading = item.status === "DOWNLOADING";
  const percent = clampPercent(item.percent);

  return (
    <div className="rounded-lg border border-border bg-white/[0.03] p-2.5 transition-colors duration-[var(--motion-hover)] hover:bg-white/[0.06]">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          {isCompleted ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
          ) : isFailed ? (
            <AlertCircle className="h-4 w-4 shrink-0 text-highlight" aria-hidden="true" />
          ) : (
            <Loader2
              className="h-4 w-4 shrink-0 animate-spin text-accent-soft motion-reduce:animate-none"
              aria-hidden="true"
            />
          )}
          <span className="truncate text-xs font-semibold text-foreground">
            {item.episodeOrdinal > 0 ? `Эпизод ${item.episodeOrdinal}` : "Загрузка"}
          </span>
          <span className="text-[10px] text-muted-foreground">#{item.releaseId}</span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <span className="text-xs font-bold tabular-nums text-accent-soft">{percent}%</span>
          <button
            type="button"
            aria-label={isDownloading ? "Отменить загрузку" : "Закрыть уведомление"}
            title={isDownloading ? "Отменить загрузку" : "Закрыть уведомление"}
            onClick={() => (isDownloading ? onCancel(item.episodeId) : onDismiss(item.episodeId))}
            className={`cursor-pointer rounded p-1 text-muted-foreground transition-colors duration-[var(--motion-hover)] hover:text-foreground ${FOCUS_RING}`}
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Progress bar: the fill is a transform, so it never animates layout. */}
      <div
        role="progressbar"
        aria-label={
          item.episodeOrdinal > 0 ? `Загрузка эпизода ${item.episodeOrdinal}` : "Загрузка"
        }
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="mb-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10"
      >
        <div
          className={`${PROGRESS_FILL} ${
            isCompleted
              ? "bg-emerald-500"
              : isFailed
                ? "bg-crimson"
                : "bg-linear-to-r from-accent to-accent-soft"
          }`}
          style={{ transform: `scaleX(${percent / 100})` }}
        />
      </div>

      <div className="flex items-center justify-between gap-2 text-[10px] tabular-nums text-muted-foreground">
        <span className="shrink-0">{formatBytes(item.downloadedBytes)}</span>
        <span className="truncate">
          {item.totalSegments > 0
            ? `${item.downloadedSegments} / ${item.totalSegments} сегментов`
            : isFailed
              ? "Не начато"
              : "Загрузка…"}
        </span>
        <span className="shrink-0">{formatBytes(item.speed)}/с</span>
      </div>
      {item.error && <div className="mt-1 truncate text-[10px] text-highlight">{item.error}</div>}
    </div>
  );
}

export function DownloadFloatingWidget() {
  const { showScreen } = useShellStore();
  const {
    activeDownloads,
    isWidgetExpanded,
    isWidgetVisible,
    toggleWidgetExpanded,
    setWidgetVisible,
    dismissDownload,
    cancelDownload,
    cancelAllDownloads,
    clearCompletedDownloads,
  } = useDownloadStore();

  const items = Object.values(activeDownloads);
  if (!isWidgetVisible || items.length === 0) {
    return null;
  }

  const activeCount = items.filter((i) => i.status === "DOWNLOADING").length;
  const avgPercent = clampPercent(
    items.reduce((acc, curr) => acc + curr.percent, 0) / Math.max(1, items.length),
  );

  return (
    <div className="pointer-events-auto fixed bottom-6 right-6 z-50 flex select-none flex-col items-end">
      {isWidgetExpanded ? (
        <div className="glass panel-enter w-80 rounded-2xl p-3.5 md:w-96">
          <div className="mb-2.5 flex items-center justify-between border-b border-white/10 pb-2.5">
            <div className="flex items-center gap-2">
              <Download className="h-4 w-4 text-accent" aria-hidden="true" />
              <span className="text-xs font-bold text-foreground">Загрузки</span>
              <Badge variant="default" className="h-4 px-1.5 text-[9px]">
                {items.length}
              </Badge>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Свернуть виджет"
                aria-expanded={isWidgetExpanded}
                onClick={toggleWidgetExpanded}
                className={`cursor-pointer rounded-md p-1 text-muted-foreground transition-colors duration-[var(--motion-hover)] hover:bg-white/10 hover:text-foreground ${FOCUS_RING}`}
              >
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Закрыть виджет"
                onClick={() => setWidgetVisible(false)}
                className={`cursor-pointer rounded-md p-1 text-muted-foreground transition-colors duration-[var(--motion-hover)] hover:bg-white/10 hover:text-foreground ${FOCUS_RING}`}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
            {items.map((item) => (
              <DownloadItemRow
                key={item.episodeId}
                item={item}
                onCancel={cancelDownload}
                onDismiss={dismissDownload}
              />
            ))}
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-2.5 text-xs">
            <button
              type="button"
              onClick={() => {
                showScreen("downloads");
                toggleWidgetExpanded();
              }}
              className={`inline-flex cursor-pointer items-center gap-1.5 font-semibold text-accent-soft transition-colors duration-[var(--motion-hover)] hover:text-accent ${FOCUS_RING}`}
            >
              <FolderDown className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Все скачанные</span>
            </button>

            <div className="flex items-center gap-2">
              {activeCount > 0 && (
                <button
                  type="button"
                  onClick={cancelAllDownloads}
                  className={`cursor-pointer text-[11px] text-highlight transition-colors duration-[var(--motion-hover)] hover:text-foreground ${FOCUS_RING}`}
                >
                  Отменить все
                </button>
              )}
              {items.some((i) => i.status !== "DOWNLOADING") && (
                <button
                  type="button"
                  onClick={clearCompletedDownloads}
                  className={`cursor-pointer text-[11px] text-muted-foreground transition-colors duration-[var(--motion-hover)] hover:text-foreground ${FOCUS_RING}`}
                >
                  Очистить
                </button>
              )}
            </div>
          </div>
        </div>
      ) : (
        <button
          type="button"
          aria-expanded={isWidgetExpanded}
          onClick={toggleWidgetExpanded}
          className={`glass group flex cursor-pointer items-center gap-2.5 rounded-full px-4 py-2.5 transition-colors duration-[var(--motion-hover)] hover:border-white/20 ${FOCUS_RING}`}
        >
          {activeCount > 0 ? (
            <Loader2
              className="h-4 w-4 animate-spin text-accent-soft motion-reduce:animate-none"
              aria-hidden="true"
            />
          ) : (
            <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          )}
          <span className="text-xs font-semibold text-foreground">
            {activeCount > 0 ? `Качается: ${activeCount}` : "Загрузки завершены"}
          </span>
          <span className="text-xs font-bold tabular-nums text-accent-soft">{avgPercent}%</span>
          <ChevronUp
            className="h-3.5 w-3.5 text-muted-foreground transition-colors group-hover:text-foreground"
            aria-hidden="true"
          />
        </button>
      )}
    </div>
  );
}
