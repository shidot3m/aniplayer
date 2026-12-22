import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Header } from "@/app/Header";
import { useCatalogStore } from "@/features/catalog";
import { DownloadFloatingWidget, useDownloadStore } from "@/features/downloads";
import { useShellStore } from "@/shared/lib/shell";

const originalAnimate = Element.prototype.animate;
const originalMatchMedia = window.matchMedia;

function stubMatchMedia(matches: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

function stubOffsets(name: string, left: number, width: number) {
  const element = screen.getByRole("button", { name });
  Object.defineProperty(element, "offsetLeft", { configurable: true, value: left });
  Object.defineProperty(element, "offsetWidth", { configurable: true, value: width });
}

afterEach(() => {
  useShellStore.setState({ activeScreen: "home", previousScreen: "home" });
  useDownloadStore.setState({ activeDownloads: {}, isWidgetVisible: true, isWidgetExpanded: true });
  Element.prototype.animate = originalAnimate;
  window.matchMedia = originalMatchMedia;
});

describe("shell navigation", () => {
  it("switches the screen from the Header", () => {
    render(<Header />);

    fireEvent.click(screen.getByRole("button", { name: /Закладки/ }));

    expect(useShellStore.getState().activeScreen).toBe("bookmarks");
  });

  it("opens the genres screen from the Header", () => {
    render(<Header />);

    fireEvent.click(screen.getByRole("button", { name: "Жанры" }));

    expect(useShellStore.getState().activeScreen).toBe("genres");
  });

  it("opens the search screen from the Header field", () => {
    render(<Header />);

    fireEvent.click(screen.getByRole("button", { name: "Поиск по каталогу" }));

    expect(useShellStore.getState().activeScreen).toBe("search");
    expect(screen.getByLabelText("Поиск по каталогу")).toBeDefined();
  });

  it("slides the indicator between links", () => {
    stubMatchMedia(false);
    const animate = vi.fn(() => ({ cancel: vi.fn() }) as unknown as Animation);
    Element.prototype.animate = animate as unknown as Element["animate"];
    render(<Header />);

    stubOffsets("Жанры", 120, 48);
    fireEvent.click(screen.getByRole("button", { name: "Жанры" }));

    expect(animate).toHaveBeenCalledTimes(1);
    const [keyframes] = animate.mock.calls[0] as unknown as [Keyframe[]];
    expect(keyframes[1]).toEqual({ transform: "translateX(120px) scaleX(48)" });
  });

  it("keeps only the opacity change for the indicator under prefers-reduced-motion", () => {
    stubMatchMedia(true);
    const animate = vi.fn(() => ({ cancel: vi.fn() }) as unknown as Animation);
    Element.prototype.animate = animate as unknown as Element["animate"];
    render(<Header />);

    stubOffsets("Жанры", 120, 48);
    fireEvent.click(screen.getByRole("button", { name: "Жанры" }));

    expect(animate).not.toHaveBeenCalled();
    const indicator = document.querySelector<HTMLElement>("[data-sliding-indicator]");
    expect(indicator?.style.transform).toBe("translateX(120px) scaleX(48)");
    expect(indicator?.className).toContain("transition-opacity");
  });

  it("switches to the downloads screen from the floating widget", () => {
    useDownloadStore.setState({
      isWidgetVisible: true,
      isWidgetExpanded: true,
      activeDownloads: {
        "ep-1": {
          episodeId: "ep-1",
          releaseId: 42,
          episodeOrdinal: 1,
          totalSegments: 10,
          downloadedSegments: 5,
          downloadedBytes: 1024,
          speed: 512,
          percent: 50,
          status: "DOWNLOADING",
          error: null,
        },
      },
    });

    render(<DownloadFloatingWidget />);
    fireEvent.click(screen.getByRole("button", { name: /Все скачанные/ }));

    expect(useShellStore.getState().activeScreen).toBe("downloads");
  });

  it("switches to the genre grid and the search screen", () => {
    useShellStore.getState().showScreen("genres");
    expect(useShellStore.getState().activeScreen).toBe("genres");

    useShellStore.getState().showScreen("search");
    expect(useShellStore.getState().activeScreen).toBe("search");
  });

  it.each(["genres", "search"] as const)("returns to %s from details", (screen) => {
    useShellStore.getState().showScreen(screen);

    useShellStore.getState().openDetails();
    expect(useShellStore.getState().activeScreen).toBe("details");

    useShellStore.getState().backFromDetails();
    expect(useShellStore.getState().activeScreen).toBe(screen);
  });

  it("remembers the screen details was opened from and returns to it", () => {
    useShellStore.getState().showScreen("bookmarks");

    useShellStore.getState().openDetails();
    expect(useShellStore.getState().activeScreen).toBe("details");

    useShellStore.getState().backFromDetails();
    expect(useShellStore.getState().activeScreen).toBe("bookmarks");
  });

  it("keeps the remembered screen when details is reopened from details", () => {
    useShellStore.getState().showScreen("downloads");
    useShellStore.getState().openDetails();

    useShellStore.getState().openDetails();
    useShellStore.getState().backFromDetails();

    expect(useShellStore.getState().activeScreen).toBe("downloads");
  });

  it("restores details after playback without changing the remembered origin", () => {
    useShellStore.getState().showScreen("bookmarks");
    useShellStore.getState().openDetails();

    useShellStore.getState().showDetails();
    useShellStore.getState().backFromDetails();

    expect(useShellStore.getState().activeScreen).toBe("bookmarks");
  });

  it("keeps navigation out of the catalog store", () => {
    expect(useCatalogStore.getState()).not.toHaveProperty("activeScreen");
    expect(useCatalogStore.getState()).not.toHaveProperty("setActiveScreen");
  });
});
