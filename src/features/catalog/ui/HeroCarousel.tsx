import { ChevronLeft, ChevronRight, Play } from "lucide-react";
import { type KeyboardEvent, useEffect, useMemo, useState } from "react";
import { useArtworkTheme } from "@/shared/lib/artworkTheme";
import { posterPathOf } from "@/shared/lib/imageSource";
import type { Release } from "@/shared/types";
import { Poster } from "@/shared/ui/poster";
import { useCatalogStore } from "../state/catalogStore";
import { featuredReleases } from "./featuredReleases";
import { useHeroRotation } from "./useHeroRotation";

interface HeroCarouselProps {
  releases: Release[];
  onPlay?: (release: Release) => void;
  onSelectRelease: (release: Release) => void;
}

export function HeroCarousel({ releases, onSelectRelease, onPlay }: HeroCarouselProps) {
  const { cachedReleases, fetchReleaseDetails, scheduleWeek } = useCatalogStore();
  const slides = useMemo(() => featuredReleases(releases, scheduleWeek), [releases, scheduleWeek]);
  const count = slides.length;
  const { active, goTo, carousel } = useHeroRotation(count);
  const activeRelease = slides[active] ?? null;

  const activeId = activeRelease?.id;
  const [fallbackId, setFallbackId] = useState<number>();
  const covers =
    activeRelease?.background_covers ??
    (activeId ? cachedReleases[activeId]?.background_covers : undefined);
  useEffect(() => {
    if (!activeId || covers !== undefined) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const details = await fetchReleaseDetails(activeId, { requireCovers: true });
      if (!cancelled && details?.background_covers === undefined) setFallbackId(activeId);
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [activeId, covers, fetchReleaseDetails]);

  const pending = covers === undefined && fallbackId !== activeId;
  useArtworkTheme(pending ? undefined : (covers?.find(posterPathOf) ?? activeRelease?.poster));

  if (count === 0 || !activeRelease) {
    return (
      <section
        aria-label="Последние релизы"
        className="flex min-h-40 pt-16 items-center justify-center rounded-lg border border-dashed border-border bg-surface/40 px-6 text-center text-[13px] text-foreground/85"
      >
        Последние релизы появятся здесь, когда каталог ответит.
      </section>
    );
  }

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      goTo(active + 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      goTo(active - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      goTo(0);
    } else if (event.key === "End") {
      event.preventDefault();
      goTo(count - 1);
    }
  };

  return (
    <section
      aria-roledescription="карусель"
      aria-label="Последние релизы"
      ref={carousel}
      onKeyDown={onKeyDown}
      className="relative -mt-[71px] overflow-hidden"
    >
      <div className="grid min-h-[460px] grid-rows-[1fr_auto_auto_auto] min-[861px]:min-h-[570px]">
        {slides.map((release, index) => {
          const isActive = index === active;
          const cached = cachedReleases[release.id];
          const details = cached ?? release;
          const artwork = release.background_covers ?? cached?.background_covers;
          const cover =
            artwork?.find(posterPathOf) ??
            details.episodes?.find((episode) => posterPathOf(episode.preview))?.preview;
          return (
            <article
              key={release.id}
              aria-roledescription="слайд"
              aria-label={`${index + 1} из ${count}: ${release.name.main}`}
              aria-hidden={!isActive}
              inert={!isActive}
              className={`relative col-start-1 row-span-full grid grid-rows-subgrid ${
                isActive ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
              }`}
            >
              <div className="hero-blend absolute inset-0">
                {(artwork !== undefined || fallbackId === release.id) && (
                  <Poster
                    source={cover ?? release}
                    fallback={cover ? release.poster : null}
                    size="hero"
                    alt=""
                    loading={isActive ? "eager" : "lazy"}
                    className={
                      cover
                        ? "absolute inset-0 object-[center_22%]"
                        : "hero-art absolute inset-y-0 right-0 h-full object-cover"
                    }
                  />
                )}
                <div aria-hidden="true" className="hero-scrim absolute inset-0" />
                <div aria-hidden="true" className="hero-glow absolute inset-0" />
              </div>

              <div className="relative z-10 row-start-2 row-end-5 grid min-w-0 max-w-[880px] grid-rows-subgrid px-5 pb-8 md:px-10 md:pb-[46px]">
                <div className="min-w-0 self-end">
                  <p className="self-start text-xs tracking-[0.02em] text-muted-foreground">
                    {release.day && (
                      <>
                        <span className="font-semibold text-accent-soft">{release.day}</span> ·{" "}
                      </>
                    )}
                    {[
                      release.episode ? `серия ${release.episode}` : null,
                      release.type?.description,
                      release.year ? String(release.year) : null,
                      (release.genres ?? details.genres)
                        ?.slice(0, 3)
                        .map((genre) => genre.name)
                        .join(", "),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  <h1 className="mt-[calc(12px-0.1em)] -mb-[0.1em] self-start line-clamp-3 max-w-[18ch] py-[0.1em] text-[clamp(34px,4.6vw,62px)] leading-[1.24] font-[650] tracking-[-0.035em] text-foreground">
                    {release.name.main}
                  </h1>
                </div>
                {release.description && (
                  <p className="mt-3.5 self-start line-clamp-3 max-w-[56ch] text-sm leading-[1.6] text-[#b9b8bf]">
                    {release.description}
                  </p>
                )}
                <div className="row-start-3 mt-[22px] flex gap-2.5">
                  <button
                    type="button"
                    onClick={() => (onPlay ?? onSelectRelease)(release)}
                    className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg bg-foreground px-[22px] text-[13px] font-semibold text-background transition-[background-color,box-shadow,translate,scale] duration-200 ease-out-strong hover:bg-accent-soft hover:shadow-lg hover:shadow-accent/25 motion-safe:hover:-translate-y-0.5 motion-safe:active:translate-y-0 motion-safe:active:scale-95 motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-hidden"
                  >
                    <Play className="size-3 fill-current" aria-hidden="true" />
                    Смотреть
                  </button>
                  {onPlay && (
                    <button
                      type="button"
                      onClick={() => onSelectRelease(release)}
                      className="h-10 cursor-pointer transition-colors duration-200 rounded-lg border border-white/20 px-5 text-[13px] font-semibold hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      Подробнее
                    </button>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {count > 1 && (
        <div className="absolute right-4 bottom-4 z-20 flex max-w-[calc(100%-2rem)] items-center gap-3 md:right-10 md:bottom-[50px]">
          <button
            type="button"
            aria-label="Предыдущий слайд"
            onClick={() => goTo(active - 1)}
            className="grid h-8 w-8 place-items-center rounded-full border border-white/20 text-foreground transition-colors duration-[var(--motion-hover)] hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-hidden"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <div className="hidden items-center min-[861px]:flex">
            {slides.map((release, index) => (
              <button
                key={release.id}
                type="button"
                aria-label={`Слайд ${index + 1}: ${release.name.main}`}
                aria-current={index === active ? "true" : undefined}
                onClick={() => goTo(index)}
                className="group/dot flex h-6 w-[22px] items-center justify-center focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-hidden"
              >
                <span
                  aria-hidden="true"
                  className={`h-0.5 w-4 rounded-sm transition-colors duration-[var(--motion-hover)] ${
                    index === active ? "bg-accent-soft" : "bg-white/25 group-hover/dot:bg-white/50"
                  }`}
                />
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-label="Следующий слайд"
            onClick={() => goTo(active + 1)}
            className="grid h-8 w-8 place-items-center rounded-full border border-white/20 text-foreground transition-colors duration-[var(--motion-hover)] hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-hidden"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </section>
  );
}
