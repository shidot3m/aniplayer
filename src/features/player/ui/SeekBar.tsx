import type React from "react";
import { useState } from "react";
import { formatTime } from "@/shared/lib/utils";
import type { SkipTimecode } from "@/shared/types";

interface SeekBarProps {
  currentTime: number;
  duration: number;
  opening?: SkipTimecode | null;
  ending?: SkipTimecode | null;
  onSeek: (seconds: number) => void;
}

interface Zone {
  start: number;
  width: number;
}

/**
 * A Skip timecode as track percentages. The Episode is the only source: no zone is drawn
 * when it carries no `opening`/`ending`, and none of the values are constants.
 */
function zoneOf(duration: number, zone?: SkipTimecode | null): Zone | null {
  if (duration <= 0 || zone?.start == null || zone?.stop == null) return null;
  const clamp = (value: number) => Math.max(0, Math.min(100, value));
  const start = clamp((zone.start / duration) * 100);
  const stop = clamp((zone.stop / duration) * 100);
  return { start, width: Math.max(0, stop - start) };
}

export function SeekBar({ currentTime, duration, opening, ending, onSeek }: SeekBarProps) {
  const [hoverPosition, setHoverPosition] = useState<number | null>(null);

  const safeDuration = duration > 0 ? duration : 1;
  const progressPercent = Math.min(100, Math.max(0, (currentTime / safeDuration) * 100));

  const openingZone = zoneOf(duration, opening);
  const endingZone = zoneOf(duration, ending);

  const handleMouseMove = (e: React.MouseEvent<HTMLInputElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const pos = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    setHoverPosition(pos * safeDuration);
  };

  const hoverPercent = hoverPosition !== null ? (hoverPosition / safeDuration) * 100 : 0;

  const isHoverInOpening =
    hoverPosition !== null &&
    opening?.start != null &&
    opening?.stop != null &&
    hoverPosition >= opening.start &&
    hoverPosition <= opening.stop;

  const isHoverInEnding =
    hoverPosition !== null &&
    ending?.start != null &&
    ending?.stop != null &&
    hoverPosition >= ending.start &&
    hoverPosition <= ending.stop;

  return (
    <div className="group relative flex h-6 w-full items-center">
      {/* Tooltip on Hover */}
      {hoverPosition !== null && duration > 0 && (
        <div
          className="glass absolute -top-8 z-30 flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-0.5 text-[11px] font-medium text-white pointer-events-none"
          style={{ left: `${Math.min(95, Math.max(5, hoverPercent))}%` }}
        >
          <span className="tabular-nums">{formatTime(hoverPosition)}</span>
          {isHoverInOpening && (
            <span className="text-highlight font-semibold text-[10px]">· Опенинг</span>
          )}
          {isHoverInEnding && (
            <span className="text-highlight font-semibold text-[10px]">· Эндинг</span>
          )}
        </div>
      )}

      {/* Track Base */}
      <div className="relative h-1.5 w-full rounded-full bg-white/20 pointer-events-none">
        {/* Hover Highlight */}
        {hoverPosition !== null && (
          <div
            className="absolute left-0 top-0 h-full rounded-full bg-white/10"
            style={{ width: `${hoverPercent}%` }}
          />
        )}

        {/* Played Progress */}
        <div
          data-testid="seekbar-progress"
          className="absolute left-0 top-0 h-full rounded-full bg-crimson"
          style={{ width: `${progressPercent}%` }}
        />

        {/* Opening Marker Segment */}
        {openingZone && openingZone.width > 0 && (
          <div
            data-testid="seekbar-opening-marker"
            title="Опенинг"
            className="absolute top-0 h-full bg-highlight/70"
            style={{ left: `${openingZone.start}%`, width: `${openingZone.width}%` }}
          />
        )}

        {/* Ending Marker Segment */}
        {endingZone && endingZone.width > 0 && (
          <div
            data-testid="seekbar-ending-marker"
            title="Эндинг"
            className="absolute top-0 h-full bg-highlight/70"
            style={{ left: `${endingZone.start}%`, width: `${endingZone.width}%` }}
          />
        )}

        {/* Thumb */}
        <div
          className="absolute top-1/2 h-3.5 w-3.5 -translate-y-1/2 -translate-x-1/2 rounded-full bg-white opacity-0 shadow-lg transition-opacity duration-[var(--motion-hover)] group-hover:opacity-100 group-focus-within:opacity-100"
          style={{ left: `${progressPercent}%` }}
        />
      </div>

      {/* Accessible native range input */}
      <input
        type="range"
        min={0}
        max={duration}
        step={0.1}
        value={currentTime}
        aria-label="Шкала времени"
        onChange={(e) => onSeek(Number(e.target.value))}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoverPosition(null)}
        className="absolute inset-0 h-full w-full cursor-pointer rounded-full opacity-0 focus-visible:opacity-20 focus-visible:ring-2 focus-visible:ring-accent"
      />
    </div>
  );
}
