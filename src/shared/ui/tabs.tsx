import * as React from "react";
import { cn } from "../lib/utils";
import { SlidingIndicator } from "./sliding-indicator";

interface TabsContextValue {
  value: string;
  onValueChange: (val: string) => void;
}

const TabsContext = React.createContext<TabsContextValue | null>(null);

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
  return (
    <TabsContext.Provider value={{ value, onValueChange }}>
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

  return (
    <button
      type="button"
      data-state={isSelected ? "active" : "inactive"}
      data-tabs-value={value}
      onClick={() => context.onValueChange(value)}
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

  return <div className={cn("mt-4", className)}>{children}</div>;
}
