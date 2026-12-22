import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CDN_BASE_URL } from "@/shared/lib/constants";
import type { ImageSource } from "@/shared/types";
import { Poster } from "@/shared/ui/poster";
import { listSourceFiles, SRC_DIR, toSrcRelative } from "./helpers/srcTree";

describe("Poster", () => {
  it("joins a relative image path to the CDN base", () => {
    render(<Poster source={{ src: "poster.jpg" }} size="card" alt="Постер" />);

    expect(screen.getByRole("img").getAttribute("src")).toBe(`${CDN_BASE_URL}/poster.jpg`);
  });

  it("keeps an absolute URL untouched", () => {
    render(<Poster source={{ src: "https://img.example/x.jpg" }} size="card" alt="Постер" />);

    expect(screen.getByRole("img").getAttribute("src")).toBe("https://img.example/x.jpg");
  });

  it("walks the ImageSource chain in order", () => {
    render(
      <Poster
        source={{
          thumbnail: "/thumb.jpg",
          optimized: {
            thumbnail: "/opt-thumb.jpg",
            preview: "/opt-preview.jpg",
            src: "/opt-src.jpg",
          },
          preview: "/preview.jpg",
          src: "/src.jpg",
        }}
        size="card"
        alt="Постер"
      />,
    );

    expect(screen.getByRole("img").getAttribute("src")).toBe(`${CDN_BASE_URL}/src.jpg`);
  });

  it("prefers each earlier ImageSource field over the later ones", () => {
    const cases: Array<[ImageSource, string]> = [
      [{ src: "/a.jpg", preview: "/b.jpg" }, "/a.jpg"],
      [{ preview: "/b.jpg", optimized: { src: "/c.jpg" } }, "/b.jpg"],
      [{ optimized: { src: "/c.jpg", preview: "/d.jpg" } }, "/c.jpg"],
      [{ optimized: { preview: "/d.jpg", thumbnail: "/e.jpg" } }, "/d.jpg"],
      [{ optimized: { thumbnail: "/e.jpg" }, thumbnail: "/f.jpg" }, "/e.jpg"],
    ];

    for (const [source, expected] of cases) {
      const { unmount } = render(<Poster source={source} size="card" alt="Постер" />);
      expect(screen.getByRole("img").getAttribute("src")).toBe(`${CDN_BASE_URL}${expected}`);
      unmount();
    }
  });

  it("uses preview when src is missing", () => {
    render(
      <Poster
        source={{ preview: "/preview.jpg", thumbnail: "/thumb.jpg" }}
        size="card"
        alt="Постер"
      />,
    );

    expect(screen.getByRole("img").getAttribute("src")).toBe(`${CDN_BASE_URL}/preview.jpg`);
  });

  it("uses an optimized variant when only optimized paths are present", () => {
    render(
      <Poster source={{ optimized: { preview: "/opt-preview.jpg" } }} size="card" alt="Постер" />,
    );

    expect(screen.getByRole("img").getAttribute("src")).toBe(`${CDN_BASE_URL}/opt-preview.jpg`);
  });

  it("renders the shared placeholder when the source is empty", () => {
    const { container } = render(<Poster source={null} size="card" alt="Постер" />);

    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByRole("img", { name: "Постер" })).toBeDefined();
  });

  it("reads the poster of a Release", () => {
    render(
      <Poster
        source={{ id: 1, name: { main: "Релиз" }, poster: { preview: "/release.jpg" } }}
        size="hero"
        alt="Релиз"
      />,
    );

    expect(screen.getByRole("img").getAttribute("src")).toBe(`${CDN_BASE_URL}/release.jpg`);
  });

  it("reads the preview of an Episode", () => {
    render(
      <Poster
        source={{ id: "ep-1", ordinal: 3, preview: { thumbnail: "/ep.jpg" } }}
        size="row"
        alt="Эпизод 3"
      />,
    );

    expect(screen.getByRole("img").getAttribute("src")).toBe(`${CDN_BASE_URL}/ep.jpg`);
  });

  it("keeps one placeholder across sizes", () => {
    const containers = (["card", "hero", "row"] as const).map((size) => {
      const { unmount } = render(<Poster source={null} size={size} alt="Постер" />);
      const placeholder = screen.getByRole("img", { name: "Постер" });
      const result = {
        className: placeholder.className,
        hasIcon: !!placeholder.querySelector("svg"),
      };
      unmount();
      return result;
    });

    expect(containers.every((entry) => entry.hasIcon)).toBe(true);
    expect(new Set(containers.map((entry) => entry.className)).size).toBe(1);
  });

  it("falls back to the fallback source when the primary image fails", () => {
    render(
      <Poster
        source={{ preview: "/ep.jpg" }}
        fallback={{ src: "/release.jpg" }}
        size="row"
        alt="Эпизод 3"
      />,
    );

    const image = screen.getByRole("img");
    expect(image.getAttribute("src")).toBe(`${CDN_BASE_URL}/ep.jpg`);
    fireEvent.error(image);
    expect(screen.getByRole("img").getAttribute("src")).toBe(`${CDN_BASE_URL}/release.jpg`);
  });
});

describe("Poster ownership", () => {
  const IMAGE_SOURCE_CHAIN =
    /\b(?:poster|preview|image)(?:\?\.|\.)(?:src|preview|thumbnail|optimized)\b/;

  it("keeps the ImageSource chain and the CDN base out of the features", () => {
    const offenders = listSourceFiles(join(SRC_DIR, "features"))
      .filter((file) => {
        const text = readFileSync(file, "utf8");
        return IMAGE_SOURCE_CHAIN.test(text) || text.includes("CDN_BASE_URL");
      })
      .map(toSrcRelative);

    expect(offenders).toEqual([]);
  });

  it("has no other home for the ImageSource chain", () => {
    const offenders = listSourceFiles()
      .filter((file) => toSrcRelative(file) !== "shared/lib/imageSource.ts")
      .filter((file) => IMAGE_SOURCE_CHAIN.test(readFileSync(file, "utf8")))
      .map(toSrcRelative);

    expect(offenders).toEqual([]);
  });
});
