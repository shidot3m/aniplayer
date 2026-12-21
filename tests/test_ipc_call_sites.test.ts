import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { listSourceFiles, toSrcRelative } from "./helpers/srcTree";

const IPC_MODULE = "shared/lib/ipc.ts";

/**
 * Call sites the catalog gateway (#95, #96) takes over, wherever they live: two catalog
 * state modules and the release franchises hook. Emptying this list is the gateway's
 * acceptance criterion; until then it is the complete, checked list of exceptions.
 */
const GATEWAY_EXCLUSIONS = [
  "features/catalog/state/catalogStore.ts",
  "features/catalog/state/genreApi.ts",
  "features/release/hooks/useFranchises.ts",
];

/** A file bypasses the adapter when it imports `invoke` directly or sniffs the runtime itself. */
function bypassesIpcAdapter(file: string): boolean {
  const text = readFileSync(file, "utf8");
  return text.includes("@tauri-apps/api/core") || text.includes("__TAURI_INTERNALS__");
}

describe("ipc adoption", () => {
  it("reaches Tauri only through the shared adapter, except the catalog gateway files", () => {
    const bypasses = listSourceFiles()
      .filter((file) => toSrcRelative(file) !== IPC_MODULE)
      .filter(bypassesIpcAdapter)
      .map(toSrcRelative)
      .sort();

    expect(bypasses).toEqual([...GATEWAY_EXCLUSIONS].sort());
  });
});
