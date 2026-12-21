import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Header } from "@/app/Header";
import { useCatalogStore } from "@/features/catalog";
import { DownloadFloatingWidget, useDownloadStore } from "@/features/downloads";
import { useShellStore } from "@/shared/lib/shell";

afterEach(() => {
  useShellStore.setState({ activeScreen: "home", previousScreen: "home" });
  useDownloadStore.setState({ activeDownloads: {}, isWidgetVisible: true, isWidgetExpanded: true });
});

describe("shell navigation", () => {
  it("switches the screen from the Header", () => {
    render(<Header />);

    fireEvent.click(screen.getByRole("button", { name: /Закладки/ }));

    expect(useShellStore.getState().activeScreen).toBe("bookmarks");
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
