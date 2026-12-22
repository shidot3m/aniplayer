import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CDN_BASE_URL } from "@/shared/lib/constants";
import { PosterOverlay } from "@/shared/ui/poster-overlay";

describe("PosterOverlay", () => {
  it("draws the poster through the shared Poster component", () => {
    render(<PosterOverlay source={{ src: "cover.jpg" }} alt="Постер релиза" />);

    expect(screen.getByRole("img", { name: "Постер релиза" }).getAttribute("src")).toBe(
      `${CDN_BASE_URL}/cover.jpg`,
    );
  });

  it("states the status plate and the content facts over the poster", () => {
    render(
      <PosterOverlay
        source={null}
        alt="Постер релиза"
        status={{ label: "Смотрю", tone: "accent" }}
        facts="ТВ · 12 эп."
      />,
    );

    expect(screen.getByText("Смотрю")).toBeDefined();
    expect(screen.getByText("ТВ · 12 эп.")).toBeDefined();
  });

  it("offers the quick Bookmark action through BookmarkMenu", () => {
    const onSelect = vi.fn();
    render(
      <PosterOverlay
        source={null}
        alt="Постер релиза"
        bookmark={{ currentCategory: null, onSelect, onRemove: vi.fn() }}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Добавить в закладки" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "В планах" }));

    expect(onSelect).toHaveBeenCalledWith("PLANNED");
  });

  it("leaves the plates and the bookmark out when they are not asked for", () => {
    const { container } = render(<PosterOverlay source={null} alt="Постер релиза" />);

    expect(container.querySelector("[data-poster-overlay-plates]")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
