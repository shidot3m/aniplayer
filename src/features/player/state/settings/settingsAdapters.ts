import { call, inTauri } from "@/shared/lib/ipc";

/**
 * The seam a Setting is persisted through. An adapter owns the physical key space of its
 * backend: SQLite rows are bare logical keys, browser storage is namespaced.
 */
export interface SettingsAdapter {
  loadAll(): Promise<Record<string, string>>;
  save(key: string, value: string): Promise<void>;
}

const BROWSER_KEY_PREFIX = "aniplayer_";

/** Browser mode: the webview's localStorage, under the app's own key prefix. */
export function browserSettingsAdapter(): SettingsAdapter {
  const storage = typeof window === "undefined" ? null : window.localStorage;
  return {
    async loadAll() {
      const stored: Record<string, string> = {};
      if (!storage) return stored;
      for (let index = 0; index < storage.length; index += 1) {
        const fullKey = storage.key(index);
        if (!fullKey?.startsWith(BROWSER_KEY_PREFIX)) continue;
        stored[fullKey.slice(BROWSER_KEY_PREFIX.length)] = storage.getItem(fullKey) ?? "";
      }
      return stored;
    },
    async save(key, value) {
      storage?.setItem(BROWSER_KEY_PREFIX + key, value);
    },
  };
}

/** Tauri: the SQLite `app_settings` table, reached through the IPC adapter. */
export function sqliteSettingsAdapter(): SettingsAdapter {
  return {
    loadAll: () => call<Record<string, string>>("db_get_settings"),
    save: (key, value) => call("db_save_setting", { key, value }),
  };
}

/** One backend per runtime: SQLite inside Tauri, browser storage in the plain-browser mode. */
export function defaultSettingsAdapter(): SettingsAdapter {
  return inTauri() ? sqliteSettingsAdapter() : browserSettingsAdapter();
}
