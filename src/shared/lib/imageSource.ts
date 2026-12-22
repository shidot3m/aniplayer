import type { ImageSource } from "../types";

/**
 * The ImageSource field vocabulary, in one place. Two consumers read it for different
 * reasons: the Poster draws the best-looking variant, the artwork palette wants the
 * smallest one. `posterPathOf` takes the full image first; `palettePathsOf` takes the
 * smallest variant first and the full artwork last.
 */
export function posterPathOf(image?: ImageSource | null): string {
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

/** Every image path of a source, smallest variant first, with duplicates kept out. */
export function palettePathsOf(image?: ImageSource | null): string[] {
  if (!image) return [];
  const paths = [
    image.optimized?.preview,
    image.preview,
    image.optimized?.thumbnail,
    image.thumbnail,
    image.optimized?.src,
    image.src,
  ];
  return [...new Set(paths.filter((path): path is string => !!path))];
}
