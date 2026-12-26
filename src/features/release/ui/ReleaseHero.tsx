import { CheckCircle2, ChevronDown, Download, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useArtworkTheme } from "@/shared/lib/artworkTheme";
import { formatDurationMinutes } from "@/shared/lib/utils";
import type { BookmarkCategory, EpisodeItem, Release } from "@/shared/types";
import { BookmarkMenu } from "@/shared/ui/bookmark-menu";
import { Button } from "@/shared/ui/button";
import { Poster } from "@/shared/ui/poster";

interface ReleaseHeroProps {
  release: Release;
  isWatched: boolean;
  currentCategory: BookmarkCategory | null;
  startEpisode: EpisodeItem | null;
  startPosition: number;
  playButtonText: string;
  isDownloadingAll: boolean;
  canDownload: boolean;
  onPlay: (ep: EpisodeItem, startPosition?: number) => void;
  onDownloadAll: () => void;
  onBookmarkChange: (cat: BookmarkCategory) => void;
  onRemoveBookmark: () => void;
}

export function ReleaseHero({
  release,
  isWatched,
  currentCategory,
  startEpisode,
  startPosition,
  playButtonText,
  isDownloadingAll,
  canDownload,
  onPlay,
  onDownloadAll,
  onBookmarkChange,
  onRemoveBookmark,
}: ReleaseHeroProps) {
  const [isDescExpanded, setIsDescExpanded] = useState(false);
  const [canExpand, setCanExpand] = useState(false);
  const descRef = useRef<HTMLParagraphElement>(null);

  // The Release's artwork drives the runtime accent.
  useArtworkTheme(release.poster);

  const descText = release.description;
  useEffect(() => {
    const el = descRef.current;
    if (!el || !descText) return;

    const checkOverflow = () => {
      if (!el) return;
      if (el.scrollHeight > el.clientHeight + 1) {
        setCanExpand(true);
      }
    };

    checkOverflow();
    const timer = setTimeout(checkOverflow, 80);
    window.addEventListener("resize", checkOverflow);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("resize", checkOverflow);
    };
  }, [descText]);

  const totalEpisodesCount = release.episodes_total || release.episodes?.length || 0;
  const metaFacts = [
    release.type?.description,
    release.year,
    formatDurationMinutes(release.average_duration_of_episode),
    totalEpisodesCount ? `${totalEpisodesCount} серий` : null,
  ].filter(Boolean);

  return (
    <div className="mb-9 flex flex-col items-start gap-9 md:flex-row">
      <div className="relative mx-auto aspect-[2/3] w-full max-w-[250px] shrink-0 overflow-hidden rounded-[8px] bg-surface md:mx-0">
        <Poster source={release} size="hero" alt={release.name.main} loading="eager" />
        {isWatched && (
          <div className="absolute left-3 top-3 z-10 flex items-center gap-1.5 rounded bg-black/70 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 refract">
            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
            <span>Просмотрено</span>
          </div>
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div>
          <p className="text-xs text-muted-foreground">{metaFacts.join(" · ")}</p>
          <h1
            className="mt-2 mb-2.5 text-[clamp(28px,3.6vw,44px)] font-[650] leading-[1.02] tracking-[-0.03em] text-foreground"
            title={release.name.alternative ?? release.name.english ?? undefined}
          >
            {release.name.main}
          </h1>
          {!!release.genres?.length && (
            <p className="text-[12.5px] text-muted-foreground">
              {release.genres.map((genre) => genre.name).join(" · ")}
            </p>
          )}
          {release.description && (
            <div className="mt-3.5 max-w-[70ch] text-[13.5px]">
              <p
                ref={descRef}
                className={`leading-[1.6] text-[#b9b8bf] ${isDescExpanded ? "" : "line-clamp-4"}`}
              >
                {release.description}
              </p>
              {canExpand && (
                <button
                  type="button"
                  onClick={() => setIsDescExpanded(!isDescExpanded)}
                  className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-sm py-0.5 text-xs font-semibold text-accent transition-colors duration-[var(--motion-hover)] hover:text-accent-soft focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-hidden"
                >
                  <span>{isDescExpanded ? "Свернуть" : "Развернуть описание"}</span>
                  <ChevronDown
                    aria-hidden="true"
                    className={`h-3.5 w-3.5 transition-transform duration-[var(--motion-hover)] ${
                      isDescExpanded ? "rotate-180" : ""
                    }`}
                  />
                </button>
              )}
            </div>
          )}
        </div>

        <div className="mt-[22px] flex flex-wrap items-center gap-2.5">
          {startEpisode ? (
            <Button
              variant="default"
              size="default"
              onClick={() => onPlay(startEpisode, startPosition)}
              className="gap-2 rounded-[8px] px-5 text-[13px] font-semibold"
            >
              <Play className="h-4 w-4 fill-current" aria-hidden="true" />
              <span>{playButtonText}</span>
            </Button>
          ) : (
            <Button disabled variant="secondary" size="default" className="rounded-lg">
              Эпизоды недоступны
            </Button>
          )}

          <BookmarkMenu
            variant="labeled"
            align="left"
            currentCategory={currentCategory}
            onSelect={onBookmarkChange}
            onRemove={onRemoveBookmark}
          />

          <Button
            variant="outline"
            size="default"
            onClick={onDownloadAll}
            disabled={!canDownload || isDownloadingAll}
            className="gap-2 rounded-[8px] px-5 text-[13px]"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>{isDownloadingAll ? "Загрузка..." : "Скачать"}</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
