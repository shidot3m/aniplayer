import { create } from "zustand";

/**
 * The player chrome's own state: which surface is open. It is separate from the playback
 * store so opening a menu or the Episode drawer cannot re-render the transport, and it never
 * reaches the Playback session.
 */
interface PlayerUiState {
  isDrawerOpen: boolean;
  isSettingsOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
}

export const usePlayerUiStore = create<PlayerUiState>((set) => ({
  isDrawerOpen: false,
  isSettingsOpen: false,
  setDrawerOpen: (open) => set({ isDrawerOpen: open }),
  setSettingsOpen: (open) => set({ isSettingsOpen: open }),
}));
