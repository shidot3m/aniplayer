import type { ReactNode } from "react";
import { cn } from "../lib/utils";
import type { BookmarkCategory } from "../types";
import { BookmarkMenu } from "./bookmark-menu";
import { Poster, type PosterSize, type PosterSource } from "./poster";

export type PosterOverlayStatusTone = "neutral" | "accent" | "success" | "warning";

export interface PosterOverlayStatus {
  label: string;
  tone?: PosterOverlayStatusTone;
}

export interface PosterOverlayBookmark {
  currentCategory: BookmarkCategory | null;
  onSelect: (category: BookmarkCategory) => void;
  onRemove: () => void;
}

export interface PosterOverlayProps {
  source: PosterSource;
  alt: string;
  size?: PosterSize;
  /** A plate stating the content state, e.g. the Bookmark category. */
  status?: PosterOverlayStatus;
  /** Small facts beside the status, e.g. «ТВ · 12 эп.». */
  facts?: ReactNode;
  /** The quick Bookmark action; omit to hide it. */
  bookmark?: PosterOverlayBookmark;
  /** Extra layer above the poster: a progress bar, a hover play mark. */
  children?: ReactNode;
  className?: string;
}

const STATUS_STYLES: Record<PosterOverlayStatusTone, string> = {
  neutral: "text-white/95",
  accent: "text-accent-soft",
  success: "bg-emerald-950/80 text-emerald-200",
  warning: "bg-amber-950/80 text-amber-200",
};

const PLATE =
  "rounded-[4px] bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold leading-normal whitespace-nowrap refract";

/**
 * A Poster with the night-cinema edges on top: the status plate, the content
 * facts and the quick Bookmark action. The image itself is always the shared
 * Poster; this surface adds nothing to the ImageSource chain.
 */
export function PosterOverlay({
  source,
  alt,
  size = "card",
  status,
  facts,
  bookmark,
  children,
  className,
}: PosterOverlayProps) {
  const plate = status && (
    <span
      className={cn(
        "flex max-w-full cursor-pointer min-w-0 items-center gap-[5px]",
        PLATE,
        STATUS_STYLES[status.tone ?? "neutral"],
      )}
    >
      <span
        aria-hidden="true"
        className="size-[5px] rounded-full bg-current shadow-[0_0_6px_currentColor]"
      />
      <span className="truncate">{status.label}</span>
    </span>
  );

  const hasPlates = !!(status || facts);

  return (
    <div
      className={cn("group/poster relative overflow-hidden rounded-[6px] bg-surface", className)}
    >
      <Poster source={source} size={size} alt={alt} />

      {hasPlates && (
        <div
          data-poster-overlay-plates=""
          className="pointer-events-none absolute inset-x-2 top-2 flex items-start gap-1.5"
        >
          {/* Flex removes the inline baseline strut that otherwise sits the plate
              a few pixels below the facts on the same row. */}
          {bookmark && plate ? (
            <div className="pointer-events-auto relative z-10 flex min-w-0">
              <BookmarkMenu {...bookmark} variant="plate" align="left" plate={plate} />
            </div>
          ) : (
            plate
          )}
          {facts && <span className={cn("ml-auto text-white/95", PLATE)}>{facts}</span>}
        </div>
      )}

      {bookmark && (
        <div
          className={cn(
            "absolute right-2 z-10 transition-opacity [@media(hover:hover)]:opacity-0 group-hover/poster:opacity-100 focus-within:opacity-100",
            hasPlates ? "top-9" : "top-2",
          )}
        >
          <BookmarkMenu {...bookmark} />
        </div>
      )}

      {children}
    </div>
  );
}
