/** One color of an artwork palette: the quantized hex and the share of pixels it covers. */
export interface PaletteColor {
  hex: string;
  share: number;
}

/** The runtime accent pair the theme store writes to `:root`. */
export interface ArtworkTheme {
  accent: string;
  accentSoft: string;
}

/** The night-cinema prototype's accent until an artwork answers. */
export const FALLBACK_THEME: ArtworkTheme = { accent: "#d9a441", accentSoft: "#e8c67f" };

/** Pixels are sampled at this edge at most: a palette needs tone, not detail. */
const SAMPLE_EDGE = 96;
/** Each channel keeps its top 4 bits, so 16³ buckets absorb compression noise. */
const BUCKET_BITS = 4;
const BUCKET_SHIFT = 8 - BUCKET_BITS;
const MAX_COLORS = 6;

const clamp = (value: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, value));

export function hexToRgb(hex: string): [number, number, number] {
  const digits = hex.replace("#", "");
  const full =
    digits.length === 3
      ? digits
          .split("")
          .map((digit) => digit + digit)
          .join("")
      : digits;
  const value = Number.parseInt(full, 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  return `#${[r, g, b]
    .map((value) =>
      Math.round(clamp(value, 0, 255))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

export function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const red = r / 255;
  const green = g / 255;
  const blue = b / 255;
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const delta = max - min;
  const s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  let h: number;
  if (max === red) h = ((green - blue) / delta + (green < blue ? 6 : 0)) / 6;
  else if (max === green) h = ((blue - red) / delta + 2) / 6;
  else h = ((red - green) / delta + 4) / 6;
  return { h: h * 360, s, l };
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hue = (((h % 360) + 360) % 360) / 360;
  if (s === 0) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const channel = (t: number) => {
    const wrapped = (t + 1) % 1;
    if (wrapped < 1 / 6) return p + (q - p) * 6 * wrapped;
    if (wrapped < 1 / 2) return q;
    if (wrapped < 2 / 3) return p + (q - p) * (2 / 3 - wrapped) * 6;
    return p;
  };
  return [channel(hue + 1 / 3) * 255, channel(hue) * 255, channel(hue - 1 / 3) * 255];
}

function hsl(h: number, s: number, l: number): string {
  const [r, g, b] = hslToRgb(h, s, l);
  return rgbToHex(r, g, b);
}

/**
 * Quantizes an RGBA bitmap into its dominant colors: each channel keeps its top 4 bits, a
 * bucket's color is the mean of the pixels that landed in it, and fully transparent pixels
 * are ignored. Pure and deterministic - equal inputs give equal palettes, ties break by hex.
 */
export function quantizePixels(
  rgba: Uint8ClampedArray | Uint8Array,
  maxColors = MAX_COLORS,
): PaletteColor[] {
  const buckets = new Map<number, { r: number; g: number; b: number; count: number }>();
  let total = 0;
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    if (rgba[i + 3] < 128) continue;
    const key =
      ((rgba[i] >> BUCKET_SHIFT) << (BUCKET_BITS * 2)) |
      ((rgba[i + 1] >> BUCKET_SHIFT) << BUCKET_BITS) |
      (rgba[i + 2] >> BUCKET_SHIFT);
    const bucket = buckets.get(key);
    if (bucket) {
      bucket.r += rgba[i];
      bucket.g += rgba[i + 1];
      bucket.b += rgba[i + 2];
      bucket.count += 1;
    } else {
      buckets.set(key, { r: rgba[i], g: rgba[i + 1], b: rgba[i + 2], count: 1 });
    }
    total += 1;
  }
  if (total === 0) return [];
  return [...buckets.values()]
    .map((bucket) => ({
      hex: rgbToHex(bucket.r / bucket.count, bucket.g / bucket.count, bucket.b / bucket.count),
      share: bucket.count / total,
    }))
    .sort((a, b) => b.share - a.share || a.hex.localeCompare(b.hex))
    .slice(0, Math.max(1, maxColors));
}

/**
 * Turns a quantized palette into the runtime accent pair, ported from the night-cinema
 * prototype: the winning color balances saturation, mid lightness and pixel share; the accent
 * keeps its hue at a readable saturation and the companion is a lighter, softer tone.
 */
export function themeFromPalette(palette: PaletteColor[]): ArtworkTheme | null {
  if (palette.length === 0) return null;
  const colors = palette.map((color) => {
    const [r, g, b] = hexToRgb(color.hex);
    return { ...color, hsl: rgbToHsl(r, g, b) };
  });
  let best = colors[0];
  let bestScore = -1;
  for (const color of colors) {
    const mid = Math.min(color.hsl.l, 1 - color.hsl.l) * 2; // peaks at lightness .5
    const score = (0.15 + color.hsl.s) * (0.3 + mid) * (0.5 + Math.sqrt(color.share));
    if (score > bestScore) {
      bestScore = score;
      best = color;
    }
  }
  const hue = best.hsl.h;
  const saturation = clamp(best.hsl.s, 0.45, 0.7);
  return {
    accent: hsl(hue, saturation, 0.62),
    accentSoft: hsl(hue, saturation * 0.85, 0.8),
  };
}

/**
 * Reads an image Blob into RGBA pixels, downscaled to a bounded sample. Browser-only seam:
 * the palette math above stays pure, and a browser that cannot decode answers null.
 */
export async function imageDataOf(blob: Blob): Promise<ImageData | null> {
  if (typeof createImageBitmap === "undefined") return null;
  const bitmap = await createImageBitmap(blob);
  try {
    const scale = Math.min(1, SAMPLE_EDGE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return null;
    context.drawImage(bitmap, 0, 0, width, height);
    return context.getImageData(0, 0, width, height);
  } finally {
    bitmap.close();
  }
}

/** The accent pair of an artwork Blob, or null when the browser cannot decode it. */
export async function paletteFromBlob(blob: Blob): Promise<ArtworkTheme | null> {
  const image = await imageDataOf(blob);
  if (!image) return null;
  return themeFromPalette(quantizePixels(image.data));
}
