import { Check, ChevronDown, Sparkles } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  ANIME4K_PRESETS,
  previewVolume,
  setVolume,
  useEnhancement,
  usePlayerStore,
} from "@/features/player";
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
          className="[--menu-limit:18rem] w-[min(24rem,calc(100vw-2rem))] overflow-y-auto bg-surface"
        >
          {ANIME4K_PRESETS.map((option) => {
            const selected = option.id === preset;
            return (
              <DropdownMenuItem
                key={option.id}
                role="menuitemradio"
                aria-checked={selected}
                onClick={() => setPreset(option.id)}
                className="flex-col items-start gap-0.5 py-2 text-foreground aria-checked:bg-accent/10"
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
    preferredQuality,
    setPreferredQuality,
    autoSkipOpEd,
    setAutoSkipOpEd,
    autoplayNext,
    setAutoplayNext,
    setAnime4kEnabled,
  } = usePlayerStore(
    useShallow(
      ({
        preferredQuality,
        setPreferredQuality,
        autoSkipOpEd,
        setAutoSkipOpEd,
        autoplayNext,
        setAutoplayNext,
        setAnime4kEnabled,
      }) => ({
        preferredQuality,
        setPreferredQuality,
        autoSkipOpEd,
        setAutoSkipOpEd,
        autoplayNext,
        setAutoplayNext,
        setAnime4kEnabled,
      }),
    ),
  );

  const { active, blocked, fault } = useEnhancement();
  const fill = useRef<HTMLDivElement>(null);
  const position = Math.max(
    0,
    QUALITY_OPTIONS.findIndex((option) => option.id === preferredQuality),
  );
  const previous = useRef(position);
  useLayoutEffect(() => {
    const node = fill.current;
    const from = previous.current;
    previous.current = position;
    if (
      !node?.animate ||
      from === position ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const vertical =
      node.offsetTop !== 0 ||
      (position === 0 && node.offsetWidth === node.parentElement?.clientWidth);
    const step = vertical ? node.offsetHeight + 4 : node.offsetWidth + 4;
    const delta = (from - position) * step;
    const axis = vertical ? "Y" : "X";
    const stretch = Math.min(1.65, 1 + Math.abs(delta) / (step * 3));
    const animation = node.animate(
      [
        { transform: `translate${axis}(${delta}px)` },
        {
          offset: 0.43,
          transform: `translate${axis}(${delta * 0.46}px) scale${axis}(${stretch})`,
          borderRadius: "24px",
        },
        {
          offset: 0.8,
          transform: `translate${axis}(${-Math.sign(delta) * 2}px) scale${axis}(0.97)`,
        },
        { transform: "none" },
      ],
      { duration: 420, easing: "cubic-bezier(.33,0,.24,1)" },
    );
    return () => animation.cancel();
  }, [position]);

  const selectedQuality = QUALITY_OPTIONS.find((option) => option.id === preferredQuality);

  return (
    <div className="text-xs text-muted-foreground">
      <div className="border-b border-border py-3.5">
        <fieldset className="m-0 min-w-0 border-0 p-0">
          <legend className="mb-2 text-sm text-foreground">Качество видео по умолчанию</legend>
          <div className="overflow-hidden rounded-lg border border-white/10 bg-white/5 p-1">
            <div className="relative grid grid-cols-1 gap-1 sm:grid-cols-3">
              <div
                ref={fill}
                data-quality-fill=""
                aria-hidden="true"
                className="pointer-events-none absolute h-[calc((100%-8px)/3)] w-full rounded-md bg-accent sm:h-full sm:w-[calc((100%-8px)/3)]"
                style={{ "--slot": position } as React.CSSProperties}
              />
              {QUALITY_OPTIONS.map((option) => {
                const selected = preferredQuality === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setPreferredQuality(option.id)}
                    className={`relative cursor-pointer rounded-md px-2 py-1.5 text-xs transition-colors duration-[var(--motion-hover)] ${
                      selected
                        ? "font-semibold text-accent-foreground"
                        : "text-muted-foreground hover:bg-white/5 hover:text-foreground"
                    }`}
                  >
                    {option.title}
                  </button>
                );
              })}
            </div>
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

      <DefaultVolume />
    </div>
  );
}

function DefaultVolume() {
  const volume = usePlayerStore((state) => state.volume);
  return (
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
        onPreview={previewVolume}
        onChange={setVolume}
        className="py-1"
      />
    </div>
  );
}
