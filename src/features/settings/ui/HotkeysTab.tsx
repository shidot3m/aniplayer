import { RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { usePlayerStore } from "@/features/player";
import type { PlayerHotkeysConfig } from "@/shared/types";
import { SettingsRow } from "./SettingsRow";

export function formatKeyName(code: string): string {
  if (!code) return "Не назначено";
  if (code === "Space") return "Пробел";
  if (code === "ArrowLeft") return "←";
  if (code === "ArrowRight") return "→";
  if (code === "ArrowUp") return "↑";
  if (code === "ArrowDown") return "↓";
  if (code === "Enter") return "Enter";
  if (code === "Backspace") return "Backspace";
  if (code === "Tab") return "Tab";
  if (code.startsWith("Key")) return code.replace("Key", "");
  if (code.startsWith("Digit")) return code.replace("Digit", "");
  return code;
}

const HOTKEY_ACTIONS: {
  id: keyof PlayerHotkeysConfig;
  label: string;
  description: string;
}[] = [
  { id: "togglePlay", label: "Воспроизведение / Пауза", description: "Старт или пауза видео" },
  { id: "seekBack", label: "Перемотка назад", description: "-5с (Shift: -30с)" },
  { id: "seekForward", label: "Перемотка вперед", description: "+5с (Shift: +30с)" },
  { id: "volumeUp", label: "Увеличить громкость", description: "+5% громкости" },
  { id: "volumeDown", label: "Уменьшить громкость", description: "-5% громкости" },
  { id: "toggleMute", label: "Без звука (Mute)", description: "Вкл/выкл звук" },
  { id: "toggleFullscreen", label: "Полный экран", description: "Полноэкранный режим" },
  { id: "skipOpEd", label: "Пропуск OP / ED", description: "Пропуск заставки или титров" },
  { id: "nextEpisode", label: "Следующий эпизод", description: "Переход к след. серии" },
  { id: "prevEpisode", label: "Предыдущий эпизод", description: "Переход к пред. серии" },
];

export function HotkeysTab({ isOpen }: { isOpen: boolean }) {
  const [recordingAction, setRecordingAction] = useState<keyof PlayerHotkeysConfig | null>(null);
  const { hotkeys, setHotkey, resetHotkeys } = usePlayerStore();

  useEffect(() => {
    if (!recordingAction || !isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      if (e.code === "Escape") {
        setRecordingAction(null);
        return;
      }

      setHotkey(recordingAction, e.code);
      setRecordingAction(null);
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [recordingAction, isOpen, setHotkey]);

  return (
    <div className="flex h-full flex-col text-xs">
      <div className="flex items-center justify-between gap-4 border-b border-border pb-2.5">
        <span className="text-xs text-muted-foreground">
          Нажмите на клавишу для назначения нового бинда
        </span>
        <button
          type="button"
          onClick={resetHotkeys}
          className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md text-xs text-muted-foreground transition-colors duration-[var(--motion-hover)] hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-accent"
        >
          <RotateCcw className="h-3 w-3" aria-hidden="true" />
          <span>Сбросить</span>
        </button>
      </div>

      {HOTKEY_ACTIONS.map((action) => {
        const currentKey = hotkeys[action.id];
        const isRecording = recordingAction === action.id;

        return (
          <SettingsRow
            key={action.id}
            title={action.label}
            hint={action.description}
            className={isRecording ? "bg-accent/5" : undefined}
          >
            <button
              type="button"
              aria-label={`Назначить клавишу: ${action.label}`}
              onClick={() => setRecordingAction(isRecording ? null : action.id)}
              className="shrink-0 cursor-pointer rounded-lg focus:outline-hidden focus-visible:ring-2 focus-visible:ring-accent"
            >
              {isRecording ? (
                <span className="animate-pulse rounded-md border border-accent/40 bg-accent/10 px-2.5 py-1 font-mono text-xs font-semibold text-accent motion-reduce:animate-none">
                  Нажмите клавишу…
                </span>
              ) : (
                <kbd className="inline-flex min-w-8 items-center justify-center rounded-md border border-white/15 bg-white/5 px-2 py-1 font-mono text-xs font-semibold text-foreground transition-colors duration-[var(--motion-hover)] hover:border-white/25 hover:bg-white/10">
                  {formatKeyName(currentKey)}
                </kbd>
              )}
            </button>
          </SettingsRow>
        );
      })}

      <div className="mt-3 rounded-lg border border-border bg-white/5 p-2.5 text-xs leading-relaxed text-muted-foreground">
        <span className="font-semibold text-foreground">Дополнительно: </span>
        <span className="font-mono text-foreground">Shift + 1..6</span> — выбор пресетов Anime4K,{" "}
        <span className="font-mono text-foreground">Shift + 0</span> — отключение фильтра,{" "}
        <span className="font-mono text-foreground">Esc</span> — отмена записи бинда.
      </div>
    </div>
  );
}
