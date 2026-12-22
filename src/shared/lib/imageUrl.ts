import { CDN_BASE_URL } from "./constants";

/**
 * The one CDN join for image paths: an absolute URL or a `data:` URI passes through, a
 * relative path gets exactly one leading slash and the AniLiberty CDN base. Display
 * (Poster) and palette loading share it so the two cannot drift.
 */
export function resolveCdnUrl(rawUrl: string): string {
  if (!rawUrl) return "";
  if (rawUrl.startsWith("http") || rawUrl.startsWith("data:")) return rawUrl;
  const cleanPath = rawUrl.startsWith("/") ? rawUrl : `/${rawUrl}`;
  return `${CDN_BASE_URL}${cleanPath}`;
}
