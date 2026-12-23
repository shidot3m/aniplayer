import { Film, Loader2 } from "lucide-react";
import { AnimeCard } from "@/features/catalog";
import { plural } from "@/shared/lib/utils";
import type { FranchiseItem, Release } from "@/shared/types";

export interface RelatedTabProps {
  isLoading: boolean;
  franchises: FranchiseItem[];
  currentReleaseId: number;
  onSelectRelease: (r: Release) => void;
}

export function RelatedTab({
  isLoading,
  franchises,
  currentReleaseId,
  onSelectRelease,
}: RelatedTabProps) {
  if (isLoading) {
    return (
      <div className="flex h-48 flex-col items-center justify-center gap-3">
        <Loader2 className="h-7 w-7 animate-spin text-accent" aria-hidden="true" />
        <p className="text-xs text-muted-foreground">Загрузка связанных релизов…</p>
      </div>
    );
  }

  const sections = franchises
    .map((franchise) => ({ franchise, releases: franchise.franchise_releases ?? [] }))
    .filter((section) => section.releases.length > 0);

  if (sections.length === 0) {
    return (
      <div className="flex min-h-[200px] flex-col items-center justify-center rounded-lg border border-dashed border-border bg-surface/40 p-6 text-center">
        <Film className="mb-3 h-8 w-8 text-faint" aria-hidden="true" />
        <h2 className="text-sm font-semibold text-foreground">Нет связанных сезонов</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Для этого аниме нет других частей или фильмов в базе
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {sections.map(({ franchise, releases }, index) => {
        const title = franchise.name || franchise.name_english || "Серия";

        return (
          <section key={franchise.id ?? index} aria-label={title}>
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <h2 className="text-sm font-semibold tracking-tight text-foreground">{title}</h2>
              <span className="text-[11px] text-faint">
                {releases.length} {plural(releases.length, ["релиз", "релиза", "релизов"])}
              </span>
            </div>

            <div className="poster-grid">
              {releases.map((item, itemIndex) => {
                const rel = item.release;
                if (!rel) return null;
                const isCurrent = rel.id === currentReleaseId;

                return (
                  <div key={item.id ?? rel.id ?? itemIndex} className="relative min-w-0">
                    <AnimeCard release={rel} onClick={() => onSelectRelease(rel)} />
                    {isCurrent && (
                      <span className="pointer-events-none absolute left-2 top-2 z-10 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-accent-soft backdrop-blur-sm">
                        Текущий
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
