import { CheckCircle2, Download, Loader2, MoreVertical, Play } from "lucide-react";
import { formatTime } from "@/shared/lib/utils";
import type { EpisodeItem, ImageSource } from "@/shared/types";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";
import { Poster } from "@/shared/ui/poster";

export interface EpisodeCardProps {
  ep: EpisodeItem;
  fallbackSource?: ImageSource | null;
  isWatched: boolean;
  isDownloading: boolean;
  onPlay: () => void;
  onToggleWatched: () => void;
  onDownload: () => void;
}

export function EpisodeCard({
  ep,
  fallbackSource,
  isWatched,
  isDownloading,
  onPlay,
  onToggleWatched,
  onDownload,
}: EpisodeCardProps) {
  return (
    <div
      className={`group relative aspect-video w-full overflow-hidden rounded-lg border bg-surface transition-colors duration-[var(--motion-hover)] ${
        isWatched
          ? "border-emerald-500/30 hover:border-emerald-500/50"
          : "border-border hover:border-white/20"
      }`}
    >
      {/* Clickable Card Action */}
      <button
        type="button"
        aria-label={`Воспроизвести эпизод ${ep.ordinal}`}
        onClick={onPlay}
        className="absolute inset-0 z-10 h-full w-full cursor-pointer rounded-lg border-0 bg-transparent p-0 text-left focus:outline-hidden focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      />

      {/* Preview Image with Fallback */}
      <Poster
        source={ep}
        fallback={fallbackSource}
        size="card"
        alt=""
        className="pointer-events-none"
      />

      {/* Ordinal and watched plates, always visible */}
      <div className="pointer-events-none absolute left-2.5 top-2.5 z-20 flex items-center gap-1.5">
        <span className="rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-white/95 backdrop-blur-sm">
          Эпизод {ep.ordinal}
        </span>
        {isWatched && (
          <span className="flex items-center gap-1 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300 backdrop-blur-sm">
            <CheckCircle2 className="h-2.5 w-2.5" aria-hidden="true" />
            Просмотрен
          </span>
        )}
      </div>

      {/* Quick Actions Dropdown, revealed on hover or focus */}
      <div className="absolute right-2.5 top-2.5 z-20 opacity-0 transition-opacity duration-[var(--motion-hover)] group-hover:opacity-100 group-focus-within:opacity-100">
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label="Действия с эпизодом"
            className="rounded-md focus:outline-hidden focus-visible:ring-2 focus-visible:ring-accent"
          >
            <div
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-white/10 bg-black/70 text-muted-foreground backdrop-blur-sm transition-colors duration-[var(--motion-hover)] hover:bg-white/20 hover:text-foreground"
              title="Действия с эпизодом"
            >
              <MoreVertical className="h-4 w-4" aria-hidden="true" />
            </div>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="right"
            role="menu"
            ariaLabel="Действия с эпизодом"
            className="w-56"
          >
            <DropdownMenuItem onClick={onToggleWatched}>
              <CheckCircle2
                className={`mr-1.5 h-3.5 w-3.5 ${isWatched ? "text-muted-foreground" : "text-emerald-400"}`}
                aria-hidden="true"
              />
              <span>{isWatched ? "Снять отметку о просмотре" : "Отметить просмотренным"}</span>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onDownload}>
              <Download className="mr-1.5 h-3.5 w-3.5 text-accent-soft" aria-hidden="true" />
              <span>{isDownloading ? "Загрузка..." : "Скачать эпизод"}</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Hover overlay: episode facts and the direct download action */}
      <div className="pointer-events-none invisible absolute inset-x-0 bottom-0 z-20 flex items-end justify-between gap-3 bg-linear-to-t/srgb from-black/95 via-black/70 to-transparent p-3 opacity-0 transition-opacity duration-[var(--motion-hover)] ease-out-strong group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100">
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold leading-tight text-foreground">
            {ep.name || `Эпизод ${ep.ordinal}`}
          </p>
          <p className="mt-0.5 flex items-center gap-2 text-[11px] text-muted-foreground">
            <span className="tabular-nums">
              {ep.duration ? formatTime(ep.duration) : ep.opening?.start ? "OP / ED" : "—"}
            </span>
            <span className="text-accent-soft">{isWatched ? "Пересмотреть" : "Смотреть"}</span>
          </p>
        </div>
        <button
          type="button"
          onClick={onDownload}
          disabled={isDownloading}
          aria-label={`Скачать эпизод ${ep.ordinal}`}
          className="pointer-events-auto grid h-7 w-7 shrink-0 cursor-pointer place-items-center rounded-md border border-white/15 bg-black/70 text-muted-foreground backdrop-blur-sm transition-colors duration-[var(--motion-hover)] hover:bg-white/20 hover:text-foreground focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-hidden disabled:cursor-default disabled:opacity-50"
        >
          {isDownloading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Center play mark on hover */}
      <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center opacity-0 transition-opacity duration-[var(--motion-hover)] group-hover:opacity-100">
        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-accent-foreground shadow-lg">
          <Play className="ml-0.5 h-3.5 w-3.5 fill-current" aria-hidden="true" />
        </div>
      </div>
    </div>
  );
}
