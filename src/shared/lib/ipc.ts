import { type InvokeArgs, invoke } from "@tauri-apps/api/core";

/**
 * The answer `call` gives when the page runs outside the Tauri shell: there is no Rust
 * backend behind the WebView. Callers that need a browser no-op branch on it explicitly;
 * everyone else lets it surface instead of losing the call silently.
 */
export class BackendUnavailableError extends Error {
  readonly code = "backend_unavailable";
  readonly command: string;

  constructor(command: string) {
    super(`Tauri backend is unavailable: "${command}" was not sent`);
    this.name = "BackendUnavailableError";
    this.command = command;
  }
}

/** Whether the page runs inside the Tauri shell, where IPC reaches the Rust backend. */
export function inTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/**
 * The one way the WebView reaches Rust: a typed IPC call. Outside Tauri the missing
 * backend is an explicit typed answer, and a backend error is passed through unchanged.
 */
export async function call<T>(command: string, args?: InvokeArgs): Promise<T> {
  if (!inTauri()) throw new BackendUnavailableError(command);
  return invoke<T>(command, args);
}
