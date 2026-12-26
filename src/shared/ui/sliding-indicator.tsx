import { useLayoutEffect, useRef } from "react";
import { cn } from "../lib/utils";

// Mirrors --motion-indicator and --ease-out-strong for environments without a
// stylesheet (tests); the live values are read from the tokens when present.
const FALLBACK_DURATION_MS = 340;
const FALLBACK_EASING = "cubic-bezier(0.22, 0.61, 0.36, 1)";

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function motionValue(element: HTMLElement, name: string, fallback: string): string {
  const value = getComputedStyle(element).getPropertyValue(name).trim();
  return value || fallback;
}

function durationMs(element: HTMLElement): number {
  const raw = motionValue(element, "--motion-indicator", `${FALLBACK_DURATION_MS}ms`);
  const parsed = Number.parseFloat(raw);
  if (!Number.isFinite(parsed)) return FALLBACK_DURATION_MS;
  return raw.endsWith("ms") ? parsed : parsed * 1000;
}

export interface SlidingIndicatorProps {
  /** The element the indicator sits under, measured in the shared offset parent. */
  target: HTMLElement | null;
  className?: string;
}

/**
 * The hairline that glides under the active tab. It measures the target and
 * animates with the Web Animations API; reduced motion places it instantly.
 */
export function SlidingIndicator({ target, className }: SlidingIndicatorProps) {
  const indicatorRef = useRef<HTMLSpanElement>(null);
  const previousRect = useRef<{ left: number; width: number } | null>(null);
  const animation = useRef<Animation | null>(null);

  useLayoutEffect(() => {
    const indicator = indicatorRef.current;
    if (!indicator || !target) return;

    const place = (withAnimation: boolean) => {
      const baseWidth = indicator.offsetWidth || 1;
      const next = { left: target.offsetLeft, width: target.offsetWidth };
      const previous = previousRect.current;
      previousRect.current = next;

      // The final geometry is always the style, so a skipped or finished
      // animation still leaves the indicator in the right place. Width is
      // encoded as scaleX over the indicator's own width: transform is the
      // only animated property, so it never triggers layout.
      indicator.style.transform = `translateX(${next.left}px) scaleX(${next.width / baseWidth})`;

      if (
        !withAnimation ||
        !previous ||
        prefersReducedMotion() ||
        typeof indicator.animate !== "function"
      ) {
        return;
      }

      animation.current?.cancel();
      animation.current = indicator.animate(
        [
          {
            transform: `translateX(${previous.left}px) scaleX(${previous.width / baseWidth})`,
          },
          { transform: `translateX(${next.left}px) scaleX(${next.width / baseWidth})` },
        ],
        {
          duration: durationMs(indicator),
          easing: motionValue(indicator, "--ease-out-strong", FALLBACK_EASING),
          fill: "both",
        },
      );
    };

    place(true);

    // A resized strip or tab changes the geometry under a running indicator;
    // re-place it without replaying the slide.
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => place(false));
    observer.observe(target);
    if (indicator.parentElement) observer.observe(indicator.parentElement);
    return () => observer.disconnect();
  }, [target]);

  return (
    <span
      ref={indicatorRef}
      aria-hidden="true"
      data-sliding-indicator=""
      className={cn(
        "pointer-events-none absolute bottom-0 left-0 z-0 h-px w-px origin-left bg-foreground",
        className,
      )}
    />
  );
}
