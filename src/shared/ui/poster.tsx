import { Film } from "lucide-react";
import { useState } from "react";
import { posterPathOf } from "../lib/imageSource";
import { resolveCdnUrl } from "../lib/imageUrl";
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

export function Poster({ source, size, alt, className, loading = "lazy", fallback }: PosterProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const primaryUrl = resolveCdnUrl(posterPathOf(imageOf(source)));
  const fallbackUrl = resolveCdnUrl(posterPathOf(fallback));
  const url = [primaryUrl, fallbackUrl]
    .filter(Boolean)
    .find((candidate) => candidate !== failedUrl);

  if (!url) {
    // A placeholder for a decorative image (empty alt) must not become a named
    // graphic: the icon stays visible, assistive technology skips it.
    const placeholderClass = cn(
      "flex h-full w-full items-center justify-center bg-linear-to-br/srgb from-black to-[#121318] text-slate-600",
      className,
    );
    return alt ? (
      <div role="img" aria-label={alt} className={placeholderClass}>
        <Film aria-hidden="true" className={PLACEHOLDER_ICON[size]} />
      </div>
    ) : (
      <div aria-hidden="true" className={placeholderClass}>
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
