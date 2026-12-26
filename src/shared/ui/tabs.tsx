import * as React from "react";
import { cn } from "../lib/utils";
import { SlidingIndicator } from "./sliding-indicator";

interface TabsContextValue {
  value: string;
  onValueChange: (val: string) => void;
  baseId: string;
}

const TabsContext = React.createContext<TabsContextValue | null>(null);

function tabId(baseId: string, value: string): string {
  return `${baseId}-tab-${value}`;
}

function panelId(baseId: string, value: string): string {
  return `${baseId}-panel-${value}`;
}

export function Tabs({
  value,
  onValueChange,
  children,
  className,
}: {
  value: string;
  onValueChange: (val: string) => void;
  children: React.ReactNode;
  className?: string;
}) {
  const baseId = React.useId();
  const context = React.useMemo(
    () => ({ value, onValueChange, baseId }),
    [value, onValueChange, baseId],
  );

  return (
    <TabsContext.Provider value={context}>
      <div className={cn("w-full", className)}>{children}</div>
    </TabsContext.Provider>
  );
}

function useTabsContext(caller: string): TabsContextValue {
  const context = React.useContext(TabsContext);
  if (!context) throw new Error(`${caller} must be used within Tabs`);
  return context;
}

export function TabsList({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const context = React.useContext(TabsContext);
  const value = context?.value;
  const listRef = React.useRef<HTMLDivElement>(null);
  const [activeTrigger, setActiveTrigger] = React.useState<HTMLElement | null>(null);

  React.useLayoutEffect(() => {
    if (value === undefined) return;
    const trigger =
      Array.from(listRef.current?.querySelectorAll<HTMLElement>("[data-tabs-value]") ?? []).find(
        (item) => item.dataset.tabsValue === value,
      ) ?? null;
    setActiveTrigger(trigger);
  }, [value]);

  return (
    <div
      ref={listRef}
      role="tablist"
      className={cn(
        "relative flex w-full items-center gap-1 overflow-x-auto border-b border-white/10 text-muted-foreground",
        className,
      )}
    >
      {value !== undefined && <SlidingIndicator target={activeTrigger} />}
      {children}
    </div>
  );
}

interface TabItemProps {
  value: string;
  children: React.ReactNode;
  className?: string;
}

export function TabsTrigger({ value, children, className }: TabItemProps) {
  const context = useTabsContext("TabsTrigger");
  const isSelected = context.value === value;

  // Arrow keys move through the strip and select as they go, the WAI-ARIA
  // tabs pattern; the trigger keeps one tab stop by roving tabIndex.
  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    const triggers = Array.from(
      event.currentTarget.parentElement?.querySelectorAll<HTMLElement>('[role="tab"]') ?? [],
    );
    if (triggers.length === 0) return;
    event.preventDefault();
    const index = triggers.indexOf(event.currentTarget);
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? triggers.length - 1
          : event.key === "ArrowRight"
            ? (index + 1) % triggers.length
            : index <= 0
              ? triggers.length - 1
              : index - 1;
    const nextTrigger = triggers[next];
    nextTrigger?.focus();
    const nextValue = nextTrigger?.dataset.tabsValue;
    if (nextValue !== undefined) context.onValueChange(nextValue);
  };

  return (
    <button
      type="button"
      role="tab"
      id={tabId(context.baseId, value)}
      aria-selected={isSelected}
      aria-controls={panelId(context.baseId, value)}
      tabIndex={isSelected ? 0 : -1}
      data-state={isSelected ? "active" : "inactive"}
      data-tabs-value={value}
      onClick={() => context.onValueChange(value)}
      onKeyDown={handleKeyDown}
      className={cn(
        "relative z-10 inline-flex shrink-0 cursor-pointer items-center justify-center whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors duration-[var(--motion-hover)] ease-out-strong focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-accent",
        isSelected ? "text-foreground" : "text-muted-foreground hover:text-foreground",
        className,
      )}
    >
      {children}
    </button>
  );
}

export function TabsContent({ value, children, className }: TabItemProps) {
  const context = useTabsContext("TabsContent");
  if (context.value !== value) return null;

  return (
    <div
      role="tabpanel"
      id={panelId(context.baseId, value)}
      aria-labelledby={tabId(context.baseId, value)}
      className={cn("panel-enter mt-4", className)}
    >
      {children}
    </div>
  );
}
