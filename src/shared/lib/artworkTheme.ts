import { useEffect, useLayoutEffect, useMemo } from "react";
import type { ImageSource } from "../types";
import { paletteFromBlob } from "./artworkPalette";
import { palettePathsOf } from "./imageSource";
import { resolveCdnUrl } from "./imageUrl";
import { call, inTauri } from "./ipc";
import { applyTheme, useThemeStore } from "./theme";

/**
 * The artwork URLs a palette may be computed from, smallest first: the optimized poster
 * variants, then the plain ones, and the full-size artwork ("background") only when no small
 * variant exists - a large background never crosses IPC while a small poster can answer.
 */
export function paletteSourceUrls(image?: ImageSource | null): string[] {
  const urls: string[] = [];
  for (const path of palettePathsOf(image)) {
    const url = resolveCdnUrl(path);
    if (url && !urls.includes(url)) urls.push(url);
  }
  return urls;
}

/**
 * Derives the runtime accent from a Release's artwork. A cached palette is painted before
 * the screen paints; otherwise the bytes come from Rust (the CDN sends no CORS headers, so
 * the WebView cannot draw the image itself) and are quantized here. Outside Tauri, or when
 * the artwork cannot be read, the current accent simply stays - no error is surfaced.
 */
export function useArtworkTheme(image?: ImageSource | null): void {
  const urls = useMemo(() => paletteSourceUrls(image), [image]);
  const primaryUrl = urls[0] ?? null;
  const cached = useThemeStore((state) =>
    primaryUrl ? state.paletteByUrl[primaryUrl] : undefined,
  );
  const setArtworkTheme = useThemeStore((state) => state.setArtworkTheme);

  // Before paint, so reopening a Release never flashes the previous accent.
  useLayoutEffect(() => {
    if (cached) applyTheme(cached);
  }, [cached]);

  useEffect(() => {
    if (urls.length === 0 || !inTauri()) return;
    let cancelled = false;
    void (async () => {
      // The order is the point: a small poster answers, and the full artwork is tried
      // only when every smaller variant failed.
      for (const url of urls) {
        if (cancelled) return;
        const known = useThemeStore.getState().paletteByUrl[url];
        if (known) {
          applyTheme(known);
          return;
        }
        try {
          const bytes = await call<ArrayBuffer>("api_artwork_bytes", { url });
          const theme = await paletteFromBlob(new Blob([bytes]));
          if (cancelled) return;
          if (theme) {
            setArtworkTheme(url, theme);
            return;
          }
        } catch {
          // Quiet fallback to the next candidate; when all fail the accent stays.
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [urls, setArtworkTheme]);
}
