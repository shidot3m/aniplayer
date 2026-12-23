import { Search, Settings, X } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { useCatalogSearch } from "@/features/catalog";
import { useDownloadStore } from "@/features/downloads";
import { type RootScreen, type Screen, useShellStore } from "@/shared/lib/shell";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { SlidingIndicator } from "@/shared/ui/sliding-indicator";

interface HeaderProps {
  onOpenSettings?: () => void;
}

/** One nav model: each link names the label it shows and the screens it owns. */
const NAV_ITEMS: { screen: RootScreen; label: string; owns: Screen[] }[] = [
  { screen: "home", label: "Каталог", owns: ["home"] },
  { screen: "genres", label: "Жанры", owns: ["genres", "genre"] },
  { screen: "bookmarks", label: "Закладки", owns: ["bookmarks"] },
  { screen: "downloads", label: "Загрузки", owns: ["downloads"] },
];

/** The link a screen belongs to; screens without one leave the indicator hidden. */
function navLinkOf(screen: Screen): RootScreen | null {
  return NAV_ITEMS.find((item) => item.owns.includes(screen))?.screen ?? null;
}

const SEARCH_FIELD_CLASS =
  "flex h-9 w-52 items-center gap-2 rounded-lg border border-border bg-white/[0.03] px-3 text-xs text-muted-foreground transition-colors duration-[var(--motion-hover)]";

/**
 * The shell chrome: the brand, the screens' links with one sliding indicator,
 * and the search and settings tools. The search field is a trigger outside the
 * search screen and the query editor on it, so the home screen never filters.
 */
export function Header({ onOpenSettings }: HeaderProps) {
  const { activeScreen, showScreen } = useShellStore();
  const isSearchScreen = activeScreen === "search";
  const { query, setQuery, searchNow, clear } = useCatalogSearch(isSearchScreen);
  const activeDownloadCount = useDownloadStore(
    (state) =>
      Object.values(state.activeDownloads).filter((download) => download.status === "DOWNLOADING")
        .length,
  );

  const linkRefs = useRef(new Map<RootScreen, HTMLButtonElement>());
  const [indicatorTarget, setIndicatorTarget] = useState<HTMLElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useLayoutEffect(() => {
    const activeLink = navLinkOf(activeScreen);
    setIndicatorTarget(activeLink ? (linkRefs.current.get(activeLink) ?? null) : null);
  }, [activeScreen]);

  useLayoutEffect(() => {
    if (isSearchScreen) searchInputRef.current?.focus();
  }, [isSearchScreen]);

  return (
    <header className="sticky top-0 z-40 flex h-16 w-full shrink-0 items-center gap-8 border-b border-border bg-background/80 px-6 backdrop-blur-xl">
      <button
        type="button"
        onClick={() => showScreen("home")}
        className="cursor-pointer rounded-lg text-[15px] font-bold tracking-tight text-foreground transition-colors duration-[var(--motion-hover)] focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-hidden"
      >
        Aniplayer
      </button>

      <nav aria-label="Основная навигация" className="relative flex items-center gap-6">
        <SlidingIndicator
          target={indicatorTarget}
          className={cn(
            "-bottom-1.5 h-px bg-foreground transition-opacity duration-[var(--motion-hover)]",
            indicatorTarget ? "opacity-100" : "opacity-0",
          )}
        />
        {NAV_ITEMS.map(({ screen, label }) => {
          const isCurrent = navLinkOf(activeScreen) === screen;
          return (
            <button
              key={screen}
              ref={(element) => {
                if (element) linkRefs.current.set(screen, element);
                else linkRefs.current.delete(screen);
              }}
              type="button"
              aria-current={isCurrent ? "page" : undefined}
              onClick={() => showScreen(screen)}
              className={cn(
                "relative z-10 cursor-pointer rounded-sm py-1 text-[13px] transition-colors duration-[var(--motion-hover)] focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-hidden",
                isCurrent ? "text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
              {screen === "downloads" && activeDownloadCount > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute -right-2 top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-accent"
                />
              )}
            </button>
          );
        })}
      </nav>

      <div className="ml-auto flex items-center gap-3">
        {isSearchScreen ? (
          <div className={cn(SEARCH_FIELD_CLASS, "focus-within:border-white/25")}>
            <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") searchNow();
              }}
              placeholder="Поиск по каталогу"
              aria-label="Поиск по каталогу"
              className="min-w-0 flex-1 bg-transparent text-xs text-foreground outline-none placeholder:text-faint"
            />
            {query && (
              <button
                type="button"
                aria-label="Очистить поиск"
                onClick={clear}
                className="grid cursor-pointer place-items-center text-muted-foreground transition-colors duration-[var(--motion-hover)] hover:text-foreground focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-hidden"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => showScreen("search")}
            aria-label="Поиск по каталогу"
            className={cn(
              SEARCH_FIELD_CLASS,
              "cursor-pointer text-left hover:border-white/20 hover:text-foreground focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-hidden",
            )}
          >
            <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Поиск по каталогу</span>
          </button>
        )}

        <Button
          variant="ghost"
          size="icon"
          onClick={onOpenSettings}
          aria-label="Настройки"
          title="Настройки"
          className="rounded-lg text-muted-foreground hover:text-foreground"
        >
          <Settings className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    </header>
  );
}
