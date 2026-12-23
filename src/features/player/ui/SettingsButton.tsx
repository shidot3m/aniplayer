import { Settings } from "lucide-react";
import { usePlayerUiStore } from "../state/playerUiStore";

/**
 * The settings trigger on the utilities island. The panel itself is a sibling surface
 * (`SettingsPanel`, drawn by `PlayerPanels` above the seek island), so opening the menu
 * cannot disturb the transport or replay the chrome's entrance.
 */
export function SettingsButton() {
  const isOpen = usePlayerUiStore((state) => state.isSettingsOpen);
  const setSettingsOpen = usePlayerUiStore((state) => state.setSettingsOpen);

  return (
    <button
      type="button"
      data-testid="player-settings-btn"
      title="Настройки плеера"
      aria-label="Настройки плеера"
      aria-haspopup="dialog"
      aria-expanded={isOpen}
      onClick={() => setSettingsOpen(!isOpen)}
      className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-muted-foreground transition-colors duration-[var(--motion-hover)] hover:bg-white/10 hover:text-white focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-accent"
    >
      <Settings className="h-4 w-4" />
    </button>
  );
}
