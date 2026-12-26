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
  variant?: "icon" | "labeled" | "plate";
  plate?: React.ReactNode;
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
  plate,
  variant = "icon",
  align = "right",
}: BookmarkMenuProps) {
  const isIcon = variant === "icon";
  const triggerLabel = currentCategory ? CATEGORY_NAMES[currentCategory] : "Добавить в закладки";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={
          variant === "plate"
            ? `Изменить закладку: ${triggerLabel}`
            : isIcon
              ? currentCategory
                ? `Закладка: ${triggerLabel}`
                : triggerLabel
              : undefined
        }
        className="flex items-center rounded-lg focus-visible:ring-2 focus-visible:ring-accent"
      >
        {variant === "plate" ? (
          plate
        ) : isIcon ? (
          <span
            className={cn(
              "flex size-[26px] items-center justify-center rounded-full refract transition-colors duration-[var(--motion-hover)]",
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
              "flex h-10 items-center gap-2 rounded-[8px] px-5 text-[13px] font-medium border transition-colors duration-[var(--motion-hover)]",
              currentCategory
                ? "bg-accent/15 border-accent/40 text-accent-soft"
                : "bg-transparent border-white/15 text-foreground hover:bg-white/5",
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
