import type React from "react";
import { useState } from "react";
import { formatTime } from "@/shared/lib/utils";
import type { SkipTimecode } from "@/shared/types";

interface SeekBarProps {
  bufferedEnd?: number;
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

export function SeekBar({
  bufferedEnd = 0,
  currentTime,
  duration,
  opening,
  ending,
  onSeek,
}: SeekBarProps) {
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
    <div className="group relative flex h-[18px] w-full items-center pt-1.5">
      {/* Tooltip on Hover */}
      {hoverPosition !== null && duration > 0 && (
        <div
          className="glass absolute -top-8 z-30 flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-0.5 text-[11px] font-medium text-white pointer-events-none"
          style={{ left: `${Math.min(95, Math.max(5, hoverPercent))}%` }}
        >
          <span className="tabular-nums">{formatTime(hoverPosition)}</span>
          {isHoverInOpening && (
            <span className="text-accent-soft font-semibold text-[10px]">· Опенинг</span>
          )}
          {isHoverInEnding && (
            <span className="text-accent-soft font-semibold text-[10px]">· Эндинг</span>
          )}
        </div>
      )}

      {/* Track Base */}
      <div className="relative h-1 w-full rounded-full bg-white/15 pointer-events-none transition-[height] duration-[160ms] group-hover:h-1.5 group-focus-within:h-1.5 motion-reduce:transition-none">
        {duration > 0 && bufferedEnd > currentTime && (
          <div
            data-testid="seekbar-buffer"
            className="absolute inset-y-0 left-0 rounded-full bg-white/15"
            style={{ width: `${Math.min(100, (bufferedEnd * 100) / duration)}%` }}
          />
        )}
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
          className="absolute left-0 top-0 h-full rounded-full bg-linear-to-r/srgb from-accent to-accent-soft"
          style={{ width: `${progressPercent}%` }}
        />

        {/* Opening Marker Segment */}
        {openingZone && openingZone.width > 0 && (
          <div
            data-testid="seekbar-opening-marker"
            title="Опенинг"
            className="absolute top-0 h-full bg-accent-soft/70"
            style={{ left: `${openingZone.start}%`, width: `${openingZone.width}%` }}
          />
        )}

        {/* Ending Marker Segment */}
        {endingZone && endingZone.width > 0 && (
          <div
            data-testid="seekbar-ending-marker"
            title="Эндинг"
            className="absolute top-0 h-full bg-[#cfd4e0]/35 ring-1 ring-inset ring-[#cfd4e0]/50"
            style={{ left: `${endingZone.start}%`, width: `${endingZone.width}%` }}
          />
        )}

        {/* Thumb */}
        <div
          className="absolute top-1/2 size-[11px] -translate-y-1/2 -translate-x-1/2 scale-0 rounded-full bg-white ring-[3px] ring-accent/35 transition-transform duration-[180ms] group-hover:scale-100 group-focus-within:scale-100 motion-reduce:transition-none"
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
