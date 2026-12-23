import { Check, ChevronDown, Sparkles } from "lucide-react";
import { ANIME4K_PRESETS, setVolume, useEnhancement, usePlayerStore } from "@/features/player";
import type { VideoQuality } from "@/shared/types";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";
import { Slider } from "@/shared/ui/slider";
import { Switch } from "@/shared/ui/switch";
import { SettingsRow } from "./SettingsRow";

const QUALITY_OPTIONS: { id: VideoQuality; title: string; desc: string }[] = [
  { id: "1080p", title: "1080p (Full HD)", desc: "Максимальная четкость" },
  { id: "720p", title: "720p (HD)", desc: "Баланс качества и трафика" },
  { id: "480p", title: "480p (SD)", desc: "Экономия трафика" },
];

/** The Anime4K preset select: one trigger, the menu keeps focus, Esc and outside clicks. */
function PresetRow() {
  const preset = usePlayerStore((state) => state.anime4kPreset);
  const setPreset = usePlayerStore((state) => state.setAnime4kPreset);
  const current = ANIME4K_PRESETS.find((option) => option.id === preset);

  return (
    <SettingsRow title="Пресет Anime4K" hint={current?.description}>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={`Пресет Anime4K: ${preset}`}
          className="flex w-52 max-w-full items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-foreground transition-colors duration-[var(--motion-hover)] hover:border-white/20 hover:bg-white/10"
        >
          <span className="truncate">{preset}</span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          role="menu"
          ariaLabel="Пресеты Anime4K"
          align="right"
          className="max-h-72 min-w-[18rem] overflow-y-auto"
        >
          {ANIME4K_PRESETS.map((option) => {
            const selected = option.id === preset;
            return (
              <DropdownMenuItem
                key={option.id}
                role="menuitemradio"
                aria-checked={selected}
                onClick={() => setPreset(option.id)}
                className="flex-col items-start gap-0.5 py-2"
              >
                <span className="flex w-full items-center justify-between gap-2 font-semibold">
                  {option.label}
                  {selected ? (
                    <Check className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
                  ) : null}
                </span>
                <span className="text-xs font-normal text-muted-foreground">
                  {option.description}
                </span>
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>
    </SettingsRow>
  );
}

export function PlaybackTab() {
  const {
    volume,
    preferredQuality,
    setPreferredQuality,
    autoSkipOpEd,
    setAutoSkipOpEd,
    autoplayNext,
    setAutoplayNext,
    setAnime4kEnabled,
  } = usePlayerStore();

  const { active, blocked, fault } = useEnhancement();
  const selectedQuality = QUALITY_OPTIONS.find((option) => option.id === preferredQuality);

  return (
    <div className="text-xs text-muted-foreground">
      <div className="border-b border-border py-3.5">
        <fieldset className="m-0 min-w-0 border-0 p-0">
          <legend className="mb-2 text-sm text-foreground">Качество видео по умолчанию</legend>
          <div className="grid grid-cols-1 gap-1 rounded-lg border border-white/10 bg-white/5 p-1 sm:grid-cols-3">
            {QUALITY_OPTIONS.map((option) => {
              const selected = preferredQuality === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setPreferredQuality(option.id)}
                  className={`cursor-pointer rounded-md px-2 py-1.5 text-xs transition-colors duration-[var(--motion-hover)] ${
                    selected
                      ? "bg-accent font-semibold text-accent-foreground"
                      : "text-muted-foreground hover:bg-white/5 hover:text-foreground"
                  }`}
                >
                  {option.title}
                </button>
              );
            })}
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">{selectedQuality?.desc}</p>
        </fieldset>
      </div>

      <SettingsRow
        title={
          <span className="flex items-center gap-2">
            <Sparkles className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            Anime4K
          </span>
        }
        hint={
          blocked ??
          fault ??
          (active ? "Включён: кадр идёт через WebGPU-рендерер" : "Выключен: кадр идёт напрямую")
        }
      >
        <Switch
          checked={active}
          disabled={blocked !== null}
          onCheckedChange={setAnime4kEnabled}
          aria-label="Переключить апскейлер Anime4K"
        />
      </SettingsRow>

      <PresetRow />

      <SettingsRow title="Автопропуск опенингов и эндингов">
        <Switch
          checked={autoSkipOpEd}
          onCheckedChange={setAutoSkipOpEd}
          aria-label="Автопропуск опенингов и эндингов"
        />
      </SettingsRow>

      <SettingsRow title="Автопереход к следующему эпизоду">
        <Switch
          checked={autoplayNext}
          onCheckedChange={setAutoplayNext}
          aria-label="Автопереход к следующему эпизоду"
        />
      </SettingsRow>

      <div className="py-3.5">
        <div className="mb-1 flex items-center justify-between">
          <span className="text-sm text-foreground">Громкость по умолчанию</span>
          <span className="text-xs font-semibold tabular-nums text-accent">{volume}%</span>
        </div>
        <Slider
          value={volume}
          min={0}
          max={100}
          step={1}
          ariaLabel="Громкость по умолчанию"
          onChange={setVolume}
          className="py-1"
        />
      </div>
    </div>
  );
}
