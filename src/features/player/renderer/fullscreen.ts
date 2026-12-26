import { call, inTauri } from "@/shared/lib/ipc";

/**
 * Leaves whichever fullscreen the app is in: the Tauri window's or the page's. The frame and
 * its controls live in one window now, so leaving fullscreen is a property of the playback
 * surface, not of a view — the store closes it when a session ends from the shell, and the
 * overlay does the same on its own way out.
 */
export async function exitAnyFullscreen(): Promise<void> {
  try {
    if (inTauri()) {
      await call("app_set_fullscreen", { fullscreen: false });
      window.dispatchEvent(new Event("aniplayer-fullscreen"));
    }
  } catch {
    /* ignore */
  }

  try {
    if (typeof document !== "undefined" && document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
    }
  } catch {
    /* ignore */
  }
}
