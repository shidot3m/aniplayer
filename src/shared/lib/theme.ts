import { create } from "zustand";
import type { ArtworkTheme } from "./artworkPalette";

/** The palette cache is small per entry but grows with every Release visited; keep a window. */
const MAX_CACHED_PALETTES = 64;

/**
 * Writes the accent pair to `:root`. Both properties are registered with `@property` and
 * transition over 600 ms in the stylesheet, so a change interpolates instead of snapping.
 */
export function applyTheme(theme: ArtworkTheme): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.style.setProperty("--accent", theme.accent);
  root.style.setProperty("--accent-soft", theme.accentSoft);
}

interface ThemeState {
  activeUrl: string | null;
  paletteByUrl: Record<string, ArtworkTheme>;
  setArtworkTheme: (url: string, theme: ArtworkTheme) => void;
}

/**
 * The runtime accent: the last applied palette and the cache keyed by artwork URL, so
 * reopening a Release repaints its accent before the screen paints instead of flashing.
 * The fallback in the stylesheet covers the time before an answer and the plain browser.
 */
export const useThemeStore = create<ThemeState>((set) => ({
  activeUrl: null,
  paletteByUrl: {},
  setArtworkTheme: (url, theme) => {
    applyTheme(theme);
    set((state) => {
      const entries = Object.entries(state.paletteByUrl).filter(([key]) => key !== url);
      entries.push([url, theme]);
      return {
        activeUrl: url,
        paletteByUrl: Object.fromEntries(entries.slice(-MAX_CACHED_PALETTES)),
      };
    });
  },
}));
