import type { Release } from "@/shared/types";
import { useCatalogStore } from "../state/catalogStore";
import { AnimeCard } from "./AnimeCard";

interface ReleasesGridProps {
  onSelectRelease: (release: Release) => void;
}

/**
 * The catalog grid: every latest Release, always. A search query no longer filters the
 * home screen - its results belong to the separate search screen (#112) - so this grid
 * reads only the latest Releases, never the search state.
 */
export function ReleasesGrid({ onSelectRelease }: ReleasesGridProps) {
  const { latestReleases } = useCatalogStore();

  return (
    <section className="mt-9">
      <div className="mb-4 flex items-baseline justify-between">
        <h2 className="text-[15px] font-semibold tracking-tight text-foreground">Новые серии</h2>
        {latestReleases.length > 0 && (
          <span className="text-[11px] text-faint">
            {latestReleases.length} релизов из каталога
          </span>
        )}
      </div>

      {latestReleases.length > 0 ? (
        <div className="poster-grid">
          {latestReleases.map((release) => (
            <AnimeCard
              key={release.id}
              release={release}
              onClick={() => onSelectRelease(release)}
            />
          ))}
        </div>
      ) : (
        <div className="flex h-32 items-center justify-center rounded-lg border border-dashed border-border bg-surface/40 text-xs text-muted-foreground">
          Релизы появятся здесь, когда каталог ответит
        </div>
      )}
    </section>
  );
}
