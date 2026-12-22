import { render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { paletteSourceUrls, useArtworkTheme } from "@/shared/lib/artworkTheme";
import { CDN_BASE_URL } from "@/shared/lib/constants";
import { useThemeStore } from "@/shared/lib/theme";
import type { ImageSource } from "@/shared/types";
import { installTauriRuntime, uninstallTauriRuntime } from "./helpers/tauriRuntime";

const invoke = vi.hoisted(() => vi.fn());
const paletteFromBlob = vi.hoisted(() => vi.fn());

vi.mock("@tauri-apps/api/core", () => ({ invoke }));
vi.mock("@/shared/lib/artworkPalette", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/shared/lib/artworkPalette")>();
  return { ...actual, paletteFromBlob };
});

const PALETTE = { accent: "#123456", accentSoft: "#abcdef" };

function Artwork({ image }: { image: ImageSource | null }) {
  useArtworkTheme(image);
  return null;
}

function accent(): string {
  return document.documentElement.style.getPropertyValue("--accent");
}

beforeEach(() => {
  useThemeStore.setState({ paletteByUrl: {} });
});

afterEach(() => {
  invoke.mockReset();
  paletteFromBlob.mockReset();
  uninstallTauriRuntime();
  document.documentElement.style.removeProperty("--accent");
  document.documentElement.style.removeProperty("--accent-soft");
});

describe("artwork theme source", () => {
  it("takes the smallest poster variant first and the full artwork last", () => {
    expect(
      paletteSourceUrls({
        src: "/src.jpg",
        thumbnail: "/thumb.jpg",
        optimized: { thumbnail: "/opt-thumb.jpg", preview: "/opt-preview.jpg" },
      }),
    ).toEqual([
      `${CDN_BASE_URL}/opt-preview.jpg`,
      `${CDN_BASE_URL}/opt-thumb.jpg`,
      `${CDN_BASE_URL}/thumb.jpg`,
      `${CDN_BASE_URL}/src.jpg`,
    ]);
  });

  it("keeps absolute URLs untouched and drops duplicates", () => {
    expect(paletteSourceUrls({ src: "https://img.example/x.jpg" })).toEqual([
      "https://img.example/x.jpg",
    ]);
    expect(paletteSourceUrls({ preview: "/same.jpg", thumbnail: "/same.jpg" })).toEqual([
      `${CDN_BASE_URL}/same.jpg`,
    ]);
  });

  it("has no source without an image", () => {
    expect(paletteSourceUrls(null)).toEqual([]);
    expect(paletteSourceUrls({})).toEqual([]);
  });
});

describe("useArtworkTheme", () => {
  it("does nothing outside the Tauri shell", () => {
    render(<Artwork image={{ src: "/a.jpg" }} />);

    expect(invoke).not.toHaveBeenCalled();
    expect(accent()).toBe("");
  });

  it("asks Rust for the bytes and applies the derived palette", async () => {
    installTauriRuntime();
    invoke.mockResolvedValueOnce(new ArrayBuffer(4));
    paletteFromBlob.mockResolvedValueOnce(PALETTE);

    render(<Artwork image={{ preview: "/preview.jpg", src: "/full.jpg" }} />);

    await waitFor(() => expect(accent()).toBe(PALETTE.accent));
    expect(invoke).toHaveBeenCalledWith("api_artwork_bytes", {
      url: `${CDN_BASE_URL}/preview.jpg`,
    });
    expect(document.documentElement.style.getPropertyValue("--accent-soft")).toBe(
      PALETTE.accentSoft,
    );
  });

  it("walks to the next artwork variant when a smaller one fails", async () => {
    installTauriRuntime();
    invoke.mockRejectedValueOnce(new Error("gone")).mockResolvedValueOnce(new ArrayBuffer(4));
    paletteFromBlob.mockResolvedValueOnce(PALETTE);

    render(<Artwork image={{ preview: "/preview.jpg", src: "/full.jpg" }} />);

    await waitFor(() => expect(accent()).toBe(PALETTE.accent));
    expect(invoke.mock.calls.map(([command, args]) => [command, args.url])).toEqual([
      ["api_artwork_bytes", `${CDN_BASE_URL}/preview.jpg`],
      ["api_artwork_bytes", `${CDN_BASE_URL}/full.jpg`],
    ]);
  });

  it("repaints a cached palette without asking Rust again", async () => {
    installTauriRuntime();
    invoke.mockResolvedValueOnce(new ArrayBuffer(4));
    paletteFromBlob.mockResolvedValueOnce(PALETTE);
    const image = { src: "/a.jpg" };

    const first = render(<Artwork image={image} />);
    await waitFor(() => expect(accent()).toBe(PALETTE.accent));
    first.unmount();
    document.documentElement.style.removeProperty("--accent");

    render(<Artwork image={image} />);

    expect(accent()).toBe(PALETTE.accent);
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it("keeps the accent and stays quiet when the artwork cannot be read", async () => {
    installTauriRuntime();
    invoke.mockRejectedValueOnce(new Error("boom"));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    render(<Artwork image={{ src: "/a.jpg" }} />);

    await waitFor(() => expect(invoke).toHaveBeenCalled());
    expect(accent()).toBe("");
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });
});
