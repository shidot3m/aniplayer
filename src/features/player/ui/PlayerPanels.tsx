import { useEffect, useRef } from "react";
import type { EpisodeItem, Release } from "@/shared/types";
import { useIsChromePanelOpen, usePlayerUiStore } from "../state/playerUiStore";
import { EpisodeDrawer } from "./EpisodeDrawer";
import { SettingsPanel } from "./SettingsPanel";

interface PlayerPanelsProps {
  release: Release;
  currentEpisode: EpisodeItem;
  watchedEpIds: Set<string>;
  onSelectEpisode: (ep: EpisodeItem) => void;
}

/**
 * The one open chrome surface, anchored in a zero-height row directly above the seek
 * island: the settings panel grows from the utilities island's side, the Episode list
 * from the episode island's side. The store keeps them mutually exclusive (ADR 0021), and
 * the anchor row guarantees neither can cover the meta line or the timeline.
 */
export function PlayerPanels({
  release,
  currentEpisode,
  watchedEpIds,
  onSelectEpisode,
}: PlayerPanelsProps) {
  const isDrawerOpen = usePlayerUiStore((state) => state.isDrawerOpen);
  const isSettingsOpen = usePlayerUiStore((state) => state.isSettingsOpen);
  const closeChrome = usePlayerUiStore((state) => state.closeChrome);
  const isPanelOpen = useIsChromePanelOpen();

  const panelKey = isDrawerOpen ? "drawer" : isSettingsOpen ? "settings" : null;
  const panelRef = useRef<HTMLDivElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!panelKey) return;
    previousFocus.current = document.activeElement as HTMLElement | null;
    panelRef.current?.focus();
    return () => previousFocus.current?.focus();
  }, [panelKey]);

  if (!isPanelOpen) return null;

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-40 flex items-end justify-between">
      {isDrawerOpen && (
        <div
          ref={panelRef}
          tabIndex={-1}
          className="player-panel-enter pointer-events-auto origin-bottom-left outline-hidden"
        >
          <EpisodeDrawer
            release={release}
            currentEpisode={currentEpisode}
            watchedEpIds={watchedEpIds}
            onSelectEpisode={(ep) => {
              onSelectEpisode(ep);
              closeChrome();
            }}
            onClose={closeChrome}
          />
        </div>
      )}

      {isSettingsOpen && (
        // The gear sits one fullscreen button and one gap from the island's right edge;
        // the margin puts the panel's origin over the trigger, not over fullscreen.
        <div
          ref={panelRef}
          tabIndex={-1}
          className="player-panel-enter pointer-events-auto ml-auto mr-[54px] origin-bottom-right outline-hidden"
        >
          <SettingsPanel />
        </div>
      )}
    </div>
  );
}
