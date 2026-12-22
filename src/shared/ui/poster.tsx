import { Film } from "lucide-react";
import { useState } from "react";
import { CDN_BASE_URL } from "../lib/constants";
import { cn } from "../lib/utils";
import type { EpisodeItem, ImageSource, ReleasePreview } from "../types";

export type PosterSize = "card" | "hero" | "row";

/** Anything the app can draw a poster from: a Release or bookmark snapshot, an Episode, or an image. */
export type PosterSource = ReleasePreview | EpisodeItem | ImageSource | null | undefined;

export interface PosterProps {
  source: PosterSource;
  size: PosterSize;
  alt: string;
  className?: string;
  loading?: "lazy" | "eager";
  fallback?: ImageSource | null;
}

const PLACEHOLDER_ICON: Record<PosterSize, string> = {
  card: "h-10 w-10",
  hero: "h-14 w-14",
  row: "h-6 w-6",
};

function isEpisodeItem(source: PosterSource): source is EpisodeItem {
  return !!source && "ordinal" in source;
}

function isReleasePreview(source: PosterSource): source is ReleasePreview {
  return !!source && "name" in source && !("ordinal" in source);
}

function imageOf(source: PosterSource): ImageSource | null {
  if (!source) return null;
  if (isEpisodeItem(source)) return source.preview ?? null;
  if (isReleasePreview(source)) return source.poster ?? null;
  return source;
}

function posterPathOf(image?: ImageSource | null): string {
  if (!image) return "";
  return (
    image.src ||
    image.preview ||
    image.optimized?.src ||
    image.optimized?.preview ||
    image.optimized?.thumbnail ||
    image.thumbnail ||
    ""
  );
}

function formatPosterUrl(rawUrl: string): string {
  if (!rawUrl) return "";
  if (rawUrl.startsWith("http") || rawUrl.startsWith("data:")) return rawUrl;
  const cleanPath = rawUrl.startsWith("/") ? rawUrl : `/${rawUrl}`;
  return `${CDN_BASE_URL}${cleanPath}`;
}

export function Poster({ source, size, alt, className, loading = "lazy", fallback }: PosterProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const primaryUrl = formatPosterUrl(posterPathOf(imageOf(source)));
  const fallbackUrl = formatPosterUrl(posterPathOf(fallback));
  const url = [primaryUrl, fallbackUrl]
    .filter(Boolean)
    .find((candidate) => candidate !== failedUrl);

  if (!url) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={cn(
          "flex h-full w-full items-center justify-center bg-linear-to-br/srgb from-black to-[#121318] text-slate-600",
          className,
        )}
      >
        <Film aria-hidden="true" className={PLACEHOLDER_ICON[size]} />
      </div>
    );
  }

  return (
    <img
      src={url}
      alt={alt}
      loading={loading}
      decoding="async"
      className={cn("h-full w-full object-cover", className)}
      onError={() => setFailedUrl(url)}
    />
  );
}
