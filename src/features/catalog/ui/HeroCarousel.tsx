import { ChevronLeft, ChevronRight } from "lucide-react";
import { type KeyboardEvent, useState } from "react";
import { useArtworkTheme } from "@/shared/lib/artworkTheme";
import type { Release } from "@/shared/types";
import { Poster } from "@/shared/ui/poster";

interface HeroCarouselProps {
  releases: Release[];
  onSelectRelease: (release: Release) => void;
}

/**
 * The home spotlight over the latest Releases: one slide shown at a time, crossfaded,
 * with dots, arrows and arrow-key control. The slides share one grid cell, so the section
 * keeps the tallest slide's height while the picture changes. The runtime accent follows
 * the active slide's artwork; a slide with no artwork simply leaves the accent alone.
 */
export function HeroCarousel({ releases, onSelectRelease }: HeroCarouselProps) {
  const slides = releases;
  const count = slides.length;
  const [requested, setRequested] = useState(0);
  const active = count > 0 ? Math.min(requested, count - 1) : 0;
  const activeRelease = slides[active] ?? null;

  useArtworkTheme(activeRelease?.poster);

  if (count === 0 || !activeRelease) {
    return (
      <section
        aria-label="Последние релизы"
        className="flex min-h-40 items-center justify-center rounded-lg border border-dashed border-border bg-surface/40 px-6 text-center text-[13px] text-muted-foreground"
      >
        Последние релизы появятся здесь, когда каталог ответит.
      </section>
    );
  }

  const goTo = (index: number) => setRequested(((index % count) + count) % count);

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
      onKeyDown={onKeyDown}
      className="relative overflow-hidden rounded-lg border border-border/60 bg-surface"
    >
      <div className="grid">
        {slides.map((release, index) => {
          const isActive = index === active;
          return (
            <article
              key={release.id}
              aria-roledescription="слайд"
              aria-label={`${index + 1} из ${count}: ${release.name.main}`}
              aria-hidden={!isActive}
              inert={!isActive}
              className={`relative col-start-1 row-start-1 flex min-h-[360px] items-end transition-opacity duration-[420ms] ease-out-strong motion-reduce:transition-none md:min-h-[440px] xl:min-h-[500px] ${
                isActive ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
              }`}
            >
              <Poster
                source={release}
                size="hero"
                alt=""
                loading={index === 0 ? "eager" : "lazy"}
                className="absolute inset-0 h-full w-full object-cover"
              />
              <div aria-hidden="true" className="hero-scrim absolute inset-0" />
              <div aria-hidden="true" className="hero-glow absolute inset-0" />

              <div className="relative z-10 max-w-2xl px-6 pb-8 md:px-10 md:pb-10">
                <p className="text-xs text-muted-foreground">
                  {[
                    release.type?.description,
                    release.year ? String(release.year) : null,
                    release.episodes_total ? `${release.episodes_total} эп.` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                <h1 className="mt-2.5 max-w-[18ch] text-3xl leading-[1.02] font-semibold tracking-[-0.03em] text-foreground md:text-5xl">
                  {release.name.main}
                </h1>
                {release.description && (
                  <p className="mt-3 line-clamp-3 max-w-[56ch] text-sm leading-relaxed text-muted-foreground">
                    {release.description}
                  </p>
                )}
                <div className="mt-5 flex gap-2.5">
                  <button
                    type="button"
                    onClick={() => onSelectRelease(release)}
                    className="rounded-md bg-foreground px-5 py-2.5 text-[13px] font-semibold text-background transition-colors duration-[var(--motion-hover)] hover:bg-white focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-hidden"
                  >
                    Смотреть
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {count > 1 && (
        <div className="absolute right-4 bottom-4 z-20 flex items-center gap-3 md:right-8 md:bottom-6">
          <button
            type="button"
            aria-label="Предыдущий слайд"
            onClick={() => goTo(active - 1)}
            className="grid h-8 w-8 place-items-center rounded-full border border-white/20 text-foreground transition-colors duration-[var(--motion-hover)] hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-hidden"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <div className="flex items-center gap-1.5">
            {slides.map((release, index) => (
              <button
                key={release.id}
                type="button"
                aria-label={`Слайд ${index + 1}: ${release.name.main}`}
                aria-current={index === active ? "true" : undefined}
                onClick={() => goTo(index)}
                className="group/dot flex h-6 w-5 items-center justify-center focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-hidden"
              >
                <span
                  aria-hidden="true"
                  className={`h-0.5 rounded-sm transition-colors duration-[var(--motion-hover)] ${
                    count > 8 ? "w-1.5" : "w-4"
                  } ${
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
