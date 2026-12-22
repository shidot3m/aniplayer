import { create } from "zustand";

/** The screens the application shell can show. */
export type Screen = "home" | "genres" | "genre" | "search" | "bookmarks" | "downloads" | "details";

/** Every screen except details: the one the shell can remember as `previousScreen`. */
export type RootScreen = Exclude<Screen, "details">;

interface ShellState {
  activeScreen: Screen;
  previousScreen: RootScreen;
  showScreen: (screen: RootScreen) => void;
  showDetails: () => void;
  openDetails: () => void;
  backFromDetails: () => void;
}

/**
 * Which screen the shell shows, and the one back-navigation policy that goes with it.
 * `openDetails` is for a release selection: it remembers where details was opened from, so
 * `backFromDetails` returns there. `showDetails` restores details without touching that
 * memory, for the player handing control back. The store lives in the shared layer because
 * feature widgets request screen changes, and a feature never depends on the application shell.
 */
export const useShellStore = create<ShellState>((set) => ({
  activeScreen: "home",
  previousScreen: "home",
  showScreen: (screen) => set({ activeScreen: screen }),
  showDetails: () => set({ activeScreen: "details" }),
  openDetails: () =>
    set((state) => ({
      activeScreen: "details",
      previousScreen: state.activeScreen === "details" ? state.previousScreen : state.activeScreen,
    })),
  backFromDetails: () => set((state) => ({ activeScreen: state.previousScreen })),
}));
