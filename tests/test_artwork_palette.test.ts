import { describe, expect, it } from "vitest";
import { quantizePixels, themeFromPalette } from "@/shared/lib/artworkPalette";

/** RGBA pixels from [r, g, b] or [r, g, b, a] tuples; alpha defaults to opaque. */
function pixels(
  ...colors: Array<[number, number, number] | [number, number, number, number]>
): Uint8ClampedArray {
  return new Uint8ClampedArray(colors.flatMap(([r, g, b, a = 255]) => [r, g, b, a]));
}

describe("artwork palette", () => {
  it("quantizes an RGBA bitmap into its dominant colors by share", () => {
    const palette = quantizePixels(
      pixels([255, 0, 0], [255, 0, 0], [255, 0, 0], [0, 0, 255], [0, 255, 0, 0], [0, 255, 0, 10]),
    );

    expect(palette).toEqual([
      { hex: "#ff0000", share: 0.75 },
      { hex: "#0000ff", share: 0.25 },
    ]);
  });

  it("averages the colors that share a quantization bucket", () => {
    // Both pixels fall in the same top-4-bits bucket; the bucket keeps their mean.
    expect(quantizePixels(pixels([240, 240, 240], [242, 242, 242]))).toEqual([
      { hex: "#f1f1f1", share: 1 },
    ]);
  });

  it("keeps a fixed number of colors", () => {
    const many = pixels(
      [255, 0, 0],
      [0, 255, 0],
      [0, 0, 255],
      [255, 255, 0],
      [0, 255, 255],
      [255, 0, 255],
      [128, 128, 128],
    );

    expect(quantizePixels(many)).toHaveLength(6);
  });

  it("returns no colors for an empty or fully transparent bitmap", () => {
    expect(quantizePixels(pixels())).toEqual([]);
    expect(quantizePixels(pixels([0, 255, 0, 0]))).toEqual([]);
  });

  it("derives the accent pair from the palette", () => {
    expect(themeFromPalette([{ hex: "#ff0000", share: 1 }])).toEqual({
      accent: "#e25a5a",
      accentSoft: "#eaaeae",
    });
  });

  it("scores saturation, mid lightness and share over raw dominance", () => {
    // The vivid teal beats the dominant near-black gray; the literal comes from the prototype.
    expect(
      themeFromPalette([
        { hex: "#101010", share: 0.8 },
        { hex: "#14b8a6", share: 0.2 },
      ]),
    ).toEqual({ accent: "#5ae2d3", accentSoft: "#aeeae4" });
  });

  it("answers null when there is no palette", () => {
    expect(themeFromPalette([])).toBeNull();
  });
});
