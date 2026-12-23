import { Sparkles, X, Zap } from "lucide-react";
import type { ReactNode } from "react";
import { getAvailableQualities } from "@/shared/lib/episode";
import { Switch } from "@/shared/ui/switch";
import { useEnhancement } from "../renderer/useEnhancement";
import { usePlayerStore } from "../state/playerStore";
import { setSpeed } from "../state/playerTransport";
import { usePlayerUiStore } from "../state/playerUiStore";

const SPEEDS = [0.75, 1.0, 1.25, 1.5, 2.0];

interface SegmentOption<T> {
  value: T;
  label: string;
}

/** One row of segmented choices, shared by Speed and Quality so they cannot drift. */
function Segmented<T extends string | number>({
  label,
  options,
  value,
  onSelect,
}: {
  label: ReactNode;
  options: SegmentOption<T>[];
  value: T;
  onSelect: (value: T) => void;
}) {
  return (
    <div>
      <span className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-foreground">
        {label}
      </span>
      <div className="flex gap-1">
        {options.map((option) => (
          <button
            key={String(option.value)}
            type="button"
            onClick={() => onSelect(option.value)}
            className={`flex-1 cursor-pointer rounded-md py-1 text-center text-[11px] font-medium transition-colors duration-[var(--motion-hover)] ${
              value === option.value
                ? "bg-crimson text-white"
                : "bg-white/5 text-muted-foreground hover:bg-white/10"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The glass settings surface, anchored by `PlayerPanels` above the seek island. */
export function SettingsPanel() {
  const setSettingsOpen = usePlayerUiStore((state) => state.setSettingsOpen);

  const speed = usePlayerStore((state) => state.speed);
  const setAnime4kEnabled = usePlayerStore((state) => state.setAnime4kEnabled);
  const autoSkipOpEd = usePlayerStore((state) => state.autoSkipOpEd);
  const setAutoSkipOpEd = usePlayerStore((state) => state.setAutoSkipOpEd);
  const autoplayNext = usePlayerStore((state) => state.autoplayNext);
  const setAutoplayNext = usePlayerStore((state) => state.setAutoplayNext);
  const activeQuality = usePlayerStore((state) => state.activeQuality);
  const setQuality = usePlayerStore((state) => state.setQuality);
  const currentEpisode = usePlayerStore((state) => state.currentEpisode);

  const qualities = getAvailableQualities(currentEpisode);
  const { active, blocked, fault } = useEnhancement();
  const upscalerHint = blocked ?? fault ?? (active ? "Включен" : "Выключен");

  return (
    <div
      role="dialog"
      aria-label="Настройки плеера"
      className="glass flex max-h-[min(60vh,30rem)] w-72 flex-col gap-3 overflow-y-auto rounded-2xl p-3"
    >
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-bold text-foreground">Настройки плеера</h3>
        <button
          type="button"
          aria-label="Закрыть настройки"
          onClick={() => setSettingsOpen(false)}
          className="cursor-pointer rounded-lg p-1 text-muted-foreground transition-colors duration-[var(--motion-hover)] hover:bg-white/10 hover:text-white focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-accent"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <Segmented
        label={
          <>
            <Zap className="h-3.5 w-3.5 text-highlight" />
            Скорость
          </>
        }
        options={SPEEDS.map((s) => ({ value: s, label: `${s}x` }))}
        value={speed}
        onSelect={setSpeed}
      />

      <div className="h-[1px] bg-white/10" />

      <Segmented
        label="Качество видео"
        options={qualities.map((q) => ({ value: q, label: q }))}
        value={activeQuality}
        onSelect={setQuality}
      />

      <div className="h-[1px] bg-white/10" />

      {/* Upscaler Toggle Only (No presets dropdown in player, preset chosen in App Settings) */}
      <div className="flex items-center justify-between py-1">
        <div>
          <span className="flex items-center gap-1.5 text-xs font-semibold text-highlight">
            <Sparkles className="h-3.5 w-3.5" />
            Апскейлер 4K
          </span>
          <span className="mt-0.5 block text-[10px] text-muted-foreground">{upscalerHint}</span>
        </div>
        <Switch
          checked={active}
          disabled={blocked !== null}
          onCheckedChange={setAnime4kEnabled}
          aria-label="Переключить апскейлер 4K"
        />
      </div>

      <div className="h-[1px] bg-white/10" />

      {/* Toggles */}
      <div className="space-y-2 pt-1 text-[11px]">
        <div className="flex items-center justify-between text-foreground hover:text-white">
          <span>Пропуск OP / ED</span>
          <Switch
            checked={autoSkipOpEd}
            onCheckedChange={setAutoSkipOpEd}
            aria-label="Пропуск опенингов и эндингов"
          />
        </div>

        <div className="flex items-center justify-between text-foreground hover:text-white">
          <span>Автопереход к след. серии</span>
          <Switch
            checked={autoplayNext}
            onCheckedChange={setAutoplayNext}
            aria-label="Автопереход к следующей серии"
          />
        </div>
      </div>
    </div>
  );
}
