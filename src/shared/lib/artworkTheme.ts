import { useEffect, useLayoutEffect } from "react";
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
  const url = paletteSourceUrls(image)[0] ?? null;
  const cached = useThemeStore((state) => (url ? state.paletteByUrl[url] : undefined));
  const setArtworkTheme = useThemeStore((state) => state.setArtworkTheme);

  // Before paint, so reopening a Release never flashes the previous accent.
  useLayoutEffect(() => {
    if (cached) applyTheme(cached);
  }, [cached]);

  useEffect(() => {
    if (!url || cached || !inTauri()) return;
    let cancelled = false;
    void (async () => {
      try {
        const bytes = await call<ArrayBuffer>("api_artwork_bytes", { url });
        const theme = await paletteFromBlob(new Blob([bytes]));
        if (!cancelled && theme) setArtworkTheme(url, theme);
      } catch {
        // Quiet fallback: the artwork is decoration, so a failed read keeps the accent.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [url, cached, setArtworkTheme]);
}
