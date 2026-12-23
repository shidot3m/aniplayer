import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BookmarksView, useBookmarksViewStore } from "@/features/bookmarks";
import { useCatalogStore } from "@/features/catalog";
import { BOOKMARK_CATEGORIES } from "@/shared/lib/releaseUtils";
import type { BookmarkCategory, BookmarkItem, Release } from "@/shared/types";

function release(id: number, title: string): Release {
  return { id, name: { main: title } } as unknown as Release;
}

function bookmark(category: BookmarkCategory, item: Release): BookmarkItem {
  return { release_id: item.id, category, release_data_json: JSON.stringify(item) };
}

function emptyBookmarks(): Record<BookmarkCategory, BookmarkItem[]> {
  const bookmarks = {} as Record<BookmarkCategory, BookmarkItem[]>;
  for (const category of BOOKMARK_CATEGORIES) bookmarks[category] = [];
  return bookmarks;
}

afterEach(() => {
  useCatalogStore.setState({ bookmarks: emptyBookmarks() });
  useBookmarksViewStore.setState({ activeCategory: "WATCHING" });
});

describe("BookmarksView", () => {
  it("keeps a counter per category and shows only the selected category", () => {
    const alfa = release(1, "Alfa");
    const bravo = release(2, "Bravo");
    useCatalogStore.setState({
      bookmarks: {
        ...emptyBookmarks(),
        WATCHING: [bookmark("WATCHING", alfa)],
        PLANNED: [bookmark("PLANNED", bravo)],
      },
    });

    render(<BookmarksView onSelectRelease={vi.fn()} />);

    expect(within(screen.getByRole("button", { name: /^Смотрю/ })).getByText("1")).toBeDefined();
    expect(within(screen.getByRole("button", { name: /^В планах/ })).getByText("1")).toBeDefined();
    expect(within(screen.getByRole("button", { name: /^Отложено/ })).getByText("0")).toBeDefined();
    expect(screen.getByRole("img", { name: "Alfa" })).toBeDefined();
    expect(screen.queryByRole("img", { name: "Bravo" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /^В планах/ }));

    expect(screen.getByRole("img", { name: "Bravo" })).toBeDefined();
    expect(screen.queryByRole("img", { name: "Alfa" })).toBeNull();
  });

  it("states an empty category instead of hiding the screen", () => {
    useCatalogStore.setState({ bookmarks: emptyBookmarks() });

    render(<BookmarksView onSelectRelease={vi.fn()} />);

    expect(screen.getByText("В категории «Смотрю» пока пусто")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /^Любимое/ }));

    expect(screen.getByText("В категории «Любимое» пока пусто")).toBeDefined();
  });

  it("keeps the selected category after leaving and returning", () => {
    useCatalogStore.setState({
      bookmarks: { ...emptyBookmarks(), PLANNED: [bookmark("PLANNED", release(2, "Bravo"))] },
    });

    const first = render(<BookmarksView onSelectRelease={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /^В планах/ }));
    first.unmount();

    render(<BookmarksView onSelectRelease={vi.fn()} />);

    expect(screen.getByRole("button", { name: /^В планах/ }).getAttribute("data-state")).toBe(
      "active",
    );
    expect(screen.getByRole("img", { name: "Bravo" })).toBeDefined();
  });
});
