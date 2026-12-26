import { FastForward, Play } from "lucide-react";
import { useEffect } from "react";
import { formatTime } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";

interface SkipToastProps {
  type: "opening" | "ending" | "next_episode";
  /** Where the skip lands: the Episode's stop timecode for the OP/ED prompt. */
  skipTo?: number | null;
  countdownSeconds?: number;
  onSkip: () => void;
}

export function SkipToast({ type, skipTo, countdownSeconds, onSkip }: SkipToastProps) {
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (
        (e.key === "s" || e.key === "S" || e.key === "ы" || e.key === "Ы") &&
        !e.ctrlKey &&
        !e.altKey &&
        !e.metaKey
      ) {
        onSkip();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onSkip]);

  if (type === "next_episode") {
    return (
      <div className="glass flex items-center gap-3 rounded-2xl px-3 py-2">
        <span className="text-xs font-semibold text-foreground">
          Следующий эпизод через{" "}
          <span className="text-accent-soft font-bold tabular-nums">{countdownSeconds ?? 0}</span> с
        </span>
        <Button
          variant="default"
          size="sm"
          onClick={onSkip}
          className="h-8 gap-1.5 px-3 text-xs font-bold"
        >
          <Play className="h-3.5 w-3.5 fill-current" />
          <span>Включить сейчас (S)</span>
        </Button>
      </div>
    );
  }

  const label = type === "opening" ? "опенинг" : "эндинг";
  const timecode = skipTo != null ? ` ${formatTime(skipTo)}` : "";

  return (
    <div className="glass flex items-center rounded-2xl p-1">
      <button
        type="button"
        onClick={onSkip}
        className="flex cursor-pointer items-center gap-2 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-semibold text-foreground transition-colors duration-[var(--motion-hover)] hover:bg-white/15 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-accent"
      >
        <FastForward className="h-4 w-4 text-accent-soft" />
        <span>
          Пропустить {label}
          {timecode}
        </span>
      </button>
    </div>
  );
}
