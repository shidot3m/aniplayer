import type * as React from "react";
import { cn } from "../lib/utils";

export interface BadgeProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: "default" | "secondary" | "outline" | "accent" | "rose";
}

export function Badge({ className, variant = "default", ...props }: BadgeProps) {
  const base =
    "inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold transition-colors duration-[var(--motion-hover)]";
  // `rose` is the legacy variant name kept for callers; both it and `default`
  // paint the Accent until the screens migrate.
  const accentPlate = "bg-accent/15 text-accent-soft border border-accent/30";
  const variants = {
    default: accentPlate,
    rose: accentPlate,
    secondary: "bg-white/10 text-foreground border border-white/15",
    outline: "border border-white/20 text-muted-foreground",
    accent: "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30",
  };

  return <div className={cn(base, variants[variant], className)} {...props} />;
}
