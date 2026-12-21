type TauriWindow = Window & { __TAURI_INTERNALS__?: unknown };

/**
 * Marks the jsdom page as running inside the Tauri shell, so the IPC adapter lets a call
 * through to the mocked `@tauri-apps/api/core` invoke. The value is never inspected: only
 * the presence of the property answers "is there a backend?".
 */
export function installTauriRuntime(): void {
  (window as TauriWindow).__TAURI_INTERNALS__ = {};
}

export function uninstallTauriRuntime(): void {
  delete (window as TauriWindow).__TAURI_INTERNALS__;
}
