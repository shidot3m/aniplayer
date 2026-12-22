import type { LucideIcon } from "lucide-react";
import type { ElementType, ReactNode } from "react";
import { cn } from "../lib/utils";
import { Badge, type BadgeProps } from "./badge";

export type MediaBadgeTone = "neutral" | "success" | "warning";

export interface MediaBadgeItem {
  label: string;
  tone?: MediaBadgeTone;
  icon?: LucideIcon;
}

interface MediaRowBaseProps {
  /** Leading visual: a poster, thumbnail or icon tile. */
  media?: ReactNode;
  title: ReactNode;
  /** Element the title renders as; `span` by default so it can sit beside badges. */
  titleAs?: ElementType;
  titleClassName?: string;
  /** Small facts rendered beside the title. */
  badges?: MediaBadgeItem[];
  /** Secondary line under the title. */
  meta?: ReactNode;
  /** Trailing controls. */
  actions?: ReactNode;
  /** Extra content under the metadata (a progress bar, a footnote). */
  children?: ReactNode;
  /** Marks the row as the current item of its list (aria-current). */
  isCurrent?: boolean;
  className?: string;
}

type MediaRowActionProps =
  | { onClick: () => void; ariaLabel: string }
  | { onClick?: undefined; ariaLabel?: string };

export type MediaRowProps = MediaRowBaseProps & MediaRowActionProps;

const BADGE_STYLES: Record<MediaBadgeTone, { variant: BadgeProps["variant"]; className: string }> =
  {
    neutral: { variant: "secondary", className: "h-4 px-1.5 py-0 text-[10px]" },
    success: {
      variant: "outline",
      className: "h-4 gap-1 px-1.5 py-0 text-[10px] border-emerald-500/30 text-emerald-400",
    },
    warning: {
      variant: "outline",
      className: "h-4 gap-1 px-1.5 py-0 text-[10px] border-amber-500/40 text-amber-400",
    },
  };

/**
 * The one horizontal media row: leading visual, a title with its badge cluster,
 * metadata, optional extra content and trailing actions. Surfaces pass their
 * own container styling through `className`.
 */
export function MediaRow({
  media,
  title,
  titleAs,
  titleClassName,
  badges,
  meta,
  actions,
  children,
  onClick,
  ariaLabel,
  isCurrent,
  className,
}: MediaRowProps) {
  const Title = titleAs ?? "span";

  return (
    <div className={cn("group/row relative flex min-w-0 items-center gap-3", className)}>
      {onClick && (
        <button
          type="button"
          onClick={onClick}
          aria-label={ariaLabel}
          aria-current={isCurrent ? "true" : undefined}
          className="absolute inset-0 z-10 cursor-pointer rounded-[inherit] border-0 bg-transparent p-0 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-accent"
        />
      )}

      {media && <div className="shrink-0">{media}</div>}

      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          <Title className={cn("truncate text-sm font-semibold text-foreground", titleClassName)}>
            {title}
          </Title>
          {badges && badges.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {badges.map((badge) => {
                const style = BADGE_STYLES[badge.tone ?? "neutral"];
                const Icon = badge.icon;
                return (
                  <Badge key={badge.label} variant={style.variant} className={style.className}>
                    {Icon && <Icon className="h-2.5 w-2.5" aria-hidden="true" />}
                    <span>{badge.label}</span>
                  </Badge>
                );
              })}
            </div>
          )}
        </div>

        {meta && (
          <div className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">{meta}</div>
        )}

        {children}
      </div>

      {actions && <div className="relative z-20 flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}
