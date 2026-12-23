import { create } from "zustand";

/**
 * The player chrome's own state: which surface is open. It is separate from the playback
 * store so opening a menu or the Episode drawer cannot re-render the transport, and it never
 * reaches the Playback session. The drawer and the settings panel are mutually exclusive
 * (ADR 0021): one Frame scrim, one surface at a time.
 */
interface PlayerUiState {
  isDrawerOpen: boolean;
  isSettingsOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  /** Closes whichever chrome surface is open, for the scrim, Esc and the panels. */
  closeChrome: () => void;
}

export const usePlayerUiStore = create<PlayerUiState>((set) => ({
  isDrawerOpen: false,
  isSettingsOpen: false,
  setDrawerOpen: (open) =>
    set(open ? { isDrawerOpen: true, isSettingsOpen: false } : { isDrawerOpen: false }),
  setSettingsOpen: (open) =>
    set(open ? { isSettingsOpen: true, isDrawerOpen: false } : { isSettingsOpen: false }),
  closeChrome: () => set({ isDrawerOpen: false, isSettingsOpen: false }),
}));

/** One answer to "is a chrome surface open", so the chrome and the scrim cannot disagree. */
export function useIsChromePanelOpen(): boolean {
  return usePlayerUiStore((state) => state.isDrawerOpen || state.isSettingsOpen);
}
