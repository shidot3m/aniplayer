import { ArrowLeft } from "lucide-react";
import type { Release } from "@/shared/types";

export interface PlayerTitleIslandProps {
  isVisible: boolean;
  release: Release;
  onBack: () => void;
}

/** The title island: back to the source screen, the Release name and its meta. */
export function PlayerTitleIsland({ isVisible, release, onBack }: PlayerTitleIslandProps) {
  const meta =
    [
      release.type?.description,
      release.year,
      release.episodes_total ? `${release.episodes_total} серий` : null,
    ]
      .filter(Boolean)
      .join(" · ") ||
    release.name.alternative ||
    release.name.english;

  return (
    <div
      className={`absolute left-8 top-0 z-30 flex h-[71px] items-center transition-[opacity,transform] duration-200 ease-out-strong ${
        isVisible
          ? "opacity-100"
          : "pointer-events-none -translate-y-1 opacity-0 motion-reduce:translate-y-0"
      }`}
    >
      <div
        data-testid="player-title-island"
        className="flex max-w-[calc(100vw-4rem)] items-center gap-[18px]"
      >
        <button
          type="button"
          data-testid="player-back-btn"
          onClick={onBack}
          className="flex size-[34px] shrink-0 cursor-pointer items-center justify-center rounded-full text-white transition-colors duration-[var(--motion-hover)] hover:bg-white/10 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-accent"
          title="Назад"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold leading-tight text-foreground">
            {release.name.main}
          </h2>
          {meta && <p className="truncate text-[11.5px] text-white/65">{meta}</p>}
        </div>
      </div>
    </div>
  );
}
