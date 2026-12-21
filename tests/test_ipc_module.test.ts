import { afterEach, describe, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn());

vi.mock("@tauri-apps/api/core", () => ({ invoke }));

import { BackendUnavailableError, call, inTauri } from "@/shared/lib/ipc";
import { installTauriRuntime, uninstallTauriRuntime } from "./helpers/tauriRuntime";

afterEach(() => {
  invoke.mockReset();
  uninstallTauriRuntime();
});

describe("ipc adapter", () => {
  it("reports the Tauri runtime only when the shell installed its internals", () => {
    expect(inTauri()).toBe(false);

    installTauriRuntime();

    expect(inTauri()).toBe(true);
  });

  it("sends the command and its args through the Tauri invoke", async () => {
    installTauriRuntime();
    invoke.mockResolvedValueOnce({ id: 7, title: "One Piece" });

    await expect(call("api_get_release", { idOrAlias: "7" })).resolves.toEqual({
      id: 7,
      title: "One Piece",
    });
    expect(invoke).toHaveBeenCalledWith("api_get_release", { idOrAlias: "7" });
  });

  it("answers with a typed error in the browser instead of dropping the call", async () => {
    const attempt = call("downloader_start_episode", { episodeId: "ep-1" });

    await expect(attempt).rejects.toBeInstanceOf(BackendUnavailableError);
    await expect(attempt).rejects.toMatchObject({
      code: "backend_unavailable",
      command: "downloader_start_episode",
    });
    expect(invoke).not.toHaveBeenCalled();
  });

  it("passes a backend error through unchanged", async () => {
    installTauriRuntime();
    const backendError = new Error("database is locked");
    invoke.mockRejectedValueOnce(backendError);

    await expect(call("db_save_setting", { key: "volume", value: "50" })).rejects.toBe(
      backendError,
    );
  });
});
