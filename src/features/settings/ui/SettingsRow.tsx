import type { ReactNode } from "react";
import { cn } from "@/shared/lib/utils";

/**
 * One settings line: a name and hint, with its control beside them or on its
 * own full-width line when the control needs the room (`stacked`).
 */
export function SettingsRow({
  title,
  hint,
  children,
  stacked = false,
  className,
}: {
  title: ReactNode;
  hint?: ReactNode;
  children?: ReactNode;
  stacked?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "border-b border-border py-3.5 last:border-b-0",
        stacked ? "space-y-2" : "flex flex-wrap items-center justify-between gap-x-6 gap-y-2",
        className,
      )}
    >
      <div className={stacked ? undefined : "min-w-48 flex-1"}>
        <p className="text-sm text-foreground">{title}</p>
        {hint ? (
          <span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">{hint}</span>
        ) : null}
      </div>
      {children ? <div className={stacked ? undefined : "ml-auto shrink-0"}>{children}</div> : null}
    </div>
  );
}
