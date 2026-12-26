import { type FC, useEffect, useRef } from "react";
import { cn } from "../lib/utils";

export interface SliderProps {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onPreview?: (val: number) => void;
  onChange: (val: number) => void;
  ariaLabel: string;
  className?: string;
}

export const Slider: FC<SliderProps> = ({
  value,
  min = 0,
  max = 100,
  step = 1,
  onChange,
  onPreview,
  ariaLabel,
  className,
}) => {
  const dragging = useRef(false);
  const pending = useRef<number | null>(null);
  const commit = () => {
    dragging.current = false;
    const final = pending.current;
    pending.current = null;
    if (final !== null) onChange(final);
  };
  useEffect(
    () => () => {
      if (pending.current !== null) onChange(pending.current);
      pending.current = null;
    },
    [onChange],
  );
  const ratio = max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;
  return (
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      aria-label={ariaLabel}
      onPointerDown={(event) => {
        if (event.button !== 0 || !onPreview) return;
        event.currentTarget.setPointerCapture?.(event.pointerId);
        dragging.current = true;
      }}
      onPointerUp={commit}
      onPointerCancel={commit}
      onLostPointerCapture={commit}
      onBlur={commit}
      onChange={(event) => {
        const next = event.currentTarget.valueAsNumber;
        if (dragging.current && onPreview) {
          pending.current = next;
          onPreview(next);
        } else onChange(next);
      }}
      style={{ "--fill": `calc(${ratio * 100}% + ${5 - ratio * 10}px)` } as React.CSSProperties}
      className={cn(
        "volume-range block w-full cursor-pointer touch-none appearance-none bg-transparent py-2 focus-visible:ring-2 focus-visible:ring-accent",
        className,
      )}
    />
  );
};
