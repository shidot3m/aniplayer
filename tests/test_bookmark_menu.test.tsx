import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CATEGORY_NAMES } from "@/shared/lib/releaseUtils";
import { BookmarkMenu } from "@/shared/ui/bookmark-menu";

function openMenu(name: RegExp = /Добавить в закладки|Закладка/) {
  const trigger = screen.getByRole("button", { name });
  fireEvent.click(trigger);
  return trigger;
}

describe("BookmarkMenu", () => {
  it("offers every Bookmark category and reports the chosen one", () => {
    const onSelect = vi.fn();
    const onRemove = vi.fn();
    render(<BookmarkMenu currentCategory={null} onSelect={onSelect} onRemove={onRemove} />);

    openMenu();

    expect(screen.getByRole("menu", { name: "Категории закладок" })).toBeDefined();

    for (const label of Object.values(CATEGORY_NAMES)) {
      expect(screen.getByRole("menuitemradio", { name: label })).toBeDefined();
    }

    fireEvent.click(screen.getByRole("menuitemradio", { name: "В планах" }));

    expect(onSelect).toHaveBeenCalledWith("PLANNED");
    expect(onRemove).not.toHaveBeenCalled();
  });

  it("removes the Bookmark when its own category is chosen again", () => {
    const onSelect = vi.fn();
    const onRemove = vi.fn();
    render(<BookmarkMenu currentCategory="WATCHING" onSelect={onSelect} onRemove={onRemove} />);

    openMenu(/Закладка/);
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Смотрю" }));

    expect(onRemove).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("marks the current category and toggles aria-expanded on the trigger", () => {
    render(<BookmarkMenu currentCategory="FAVORITES" onSelect={() => {}} onRemove={() => {}} />);

    const trigger = screen.getByRole("button", { name: "Закладка: Любимое" });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(trigger);

    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(
      screen.getByRole("menuitemradio", { name: "Любимое" }).getAttribute("aria-checked"),
    ).toBe("true");
    expect(screen.getByRole("menuitemradio", { name: "Смотрю" }).getAttribute("aria-checked")).toBe(
      "false",
    );
  });

  it("closes on Escape", () => {
    render(<BookmarkMenu currentCategory={null} onSelect={() => {}} onRemove={() => {}} />);
    openMenu();

    fireEvent.keyDown(window, { key: "Escape" });

    expect(screen.queryByRole("menuitemradio")).toBeNull();
  });

  it("moves focus into the menu and between items with the keyboard", () => {
    render(<BookmarkMenu currentCategory={null} onSelect={() => {}} onRemove={() => {}} />);
    const trigger = openMenu();
    expect(trigger.getAttribute("aria-haspopup")).toBe("menu");

    const watching = screen.getByRole("menuitemradio", { name: "Смотрю" });
    expect(document.activeElement).toBe(watching);

    fireEvent.keyDown(watching, { key: "ArrowDown" });
    expect(document.activeElement).toBe(screen.getByRole("menuitemradio", { name: "В планах" }));

    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "End" });
    expect(document.activeElement).toBe(screen.getByRole("menuitemradio", { name: "Просмотрено" }));

    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "Home" });
    expect(document.activeElement).toBe(watching);

    fireEvent.keyDown(watching, { key: "ArrowUp" });
    expect(document.activeElement).toBe(screen.getByRole("menuitemradio", { name: "Просмотрено" }));
  });

  it("returns focus to the trigger when the menu closes", () => {
    render(<BookmarkMenu currentCategory={null} onSelect={() => {}} onRemove={() => {}} />);
    const trigger = openMenu();

    fireEvent.click(screen.getByRole("menuitemradio", { name: "В планах" }));
    expect(document.activeElement).toBe(trigger);

    fireEvent.click(trigger);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(document.activeElement).toBe(trigger);
  });

  it("shows the current category in the labeled variant", () => {
    render(
      <BookmarkMenu
        variant="labeled"
        currentCategory="WATCHED"
        onSelect={() => {}}
        onRemove={() => {}}
      />,
    );

    expect(screen.getByRole("button", { name: "Просмотрено" })).toBeDefined();
  });
});
