import { ArrowLeft } from "lucide-react";
import type { Release } from "@/shared/types";

export interface PlayerTitleIslandProps {
  isVisible: boolean;
  release: Release;
  onBack: () => void;
  onGoToRelease: () => void;
}

/** The title island: back to the source screen, the Release name and its meta. */
export function PlayerTitleIsland({
  isVisible,
  release,
  onBack,
  onGoToRelease,
}: PlayerTitleIslandProps) {
  const meta = release.name.alternative || release.name.english;

  return (
    <div
      className={`absolute left-6 top-6 z-30 transition-[opacity,transform] duration-200 ease-out-strong ${
        isVisible
          ? "opacity-100"
          : "pointer-events-none -translate-y-1 opacity-0 motion-reduce:translate-y-0"
      }`}
    >
      <div
        data-testid="player-title-island"
        className="glass flex max-w-[min(36rem,calc(100vw-3rem))] items-center gap-3 rounded-2xl p-1.5 pr-2"
      >
        <button
          type="button"
          data-testid="player-back-btn"
          onClick={onBack}
          className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl text-white transition-colors duration-[var(--motion-hover)] hover:bg-white/10 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-accent"
          title="Назад"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0">
          <h2 className="truncate text-sm font-bold leading-tight text-foreground">
            {release.name.main}
          </h2>
          {meta && <p className="truncate text-[11px] text-muted-foreground">{meta}</p>}
        </div>
        <button
          type="button"
          data-testid="player-to-anime-btn"
          onClick={onGoToRelease}
          className="ml-2 shrink-0 cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors duration-[var(--motion-hover)] hover:bg-white/10 hover:text-white focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-accent"
        >
          К релизу
        </button>
      </div>
    </div>
  );
}
