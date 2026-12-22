import { Bookmark } from "lucide-react";
import { BOOKMARK_CATEGORIES, CATEGORY_NAMES } from "../lib/releaseUtils";
import { cn } from "../lib/utils";
import type { BookmarkCategory } from "../types";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "./dropdown-menu";

export interface BookmarkMenuProps {
  currentCategory: BookmarkCategory | null;
  onSelect: (category: BookmarkCategory) => void;
  onRemove: () => void;
  /** `icon` is the compact card trigger; `labeled` shows the category beside the icon. */
  variant?: "icon" | "labeled";
  align?: "left" | "right";
}

/**
 * The one Bookmark category menu: a trigger plus the seven categories, with the
 * toggle rule (picking the current category removes the Bookmark).
 */
export function BookmarkMenu({
  currentCategory,
  onSelect,
  onRemove,
  variant = "icon",
  align = "right",
}: BookmarkMenuProps) {
  const isIcon = variant === "icon";
  const triggerLabel = currentCategory ? CATEGORY_NAMES[currentCategory] : "Добавить в закладки";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={
          isIcon ? (currentCategory ? `Закладка: ${triggerLabel}` : triggerLabel) : undefined
        }
        className="rounded-lg focus-visible:ring-2 focus-visible:ring-accent"
      >
        {isIcon ? (
          <span
            className={cn(
              "flex h-7 w-7 items-center justify-center rounded-lg backdrop-blur-xl transition-colors duration-[var(--motion-hover)]",
              currentCategory
                ? "bg-accent text-accent-foreground"
                : "bg-black/70 text-muted-foreground hover:bg-white/20 hover:text-foreground border border-white/10",
            )}
          >
            <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        ) : (
          <span
            className={cn(
              "flex h-11 items-center gap-2 rounded-xl px-4 text-xs font-semibold border transition-colors duration-[var(--motion-hover)]",
              currentCategory
                ? "bg-accent/15 border-accent/40 text-accent-soft"
                : "bg-surface border-white/10 text-muted-foreground hover:border-white/20 hover:text-foreground",
            )}
          >
            <Bookmark className="h-4 w-4" aria-hidden="true" />
            <span>{triggerLabel}</span>
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align={align}
        role="menu"
        ariaLabel="Категории закладок"
        className={cn(isIcon ? "w-40" : "w-48")}
      >
        {BOOKMARK_CATEGORIES.map((category) => {
          const isCurrent = currentCategory === category;
          return (
            <DropdownMenuItem
              key={category}
              role="menuitemradio"
              aria-checked={isCurrent}
              onClick={() => {
                if (isCurrent) {
                  onRemove();
                } else {
                  onSelect(category);
                }
              }}
              className={isCurrent ? "text-accent-soft font-semibold" : ""}
            >
              <span className="truncate">{CATEGORY_NAMES[category]}</span>
              {isCurrent && (
                <span aria-hidden="true" className="ml-auto text-xs">
                  ✓
                </span>
              )}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
