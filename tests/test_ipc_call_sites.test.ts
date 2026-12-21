import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { listSourceFiles, toSrcRelative } from "./helpers/srcTree";

const IPC_MODULE = "shared/lib/ipc.ts";
const HTTP_BASE_DEFINITION = "shared/lib/constants.ts";
const CATALOG_HTTP_TRANSPORT = "features/catalog/api/catalogTransports.ts";

/** A file bypasses the adapter when it imports `invoke` directly or sniffs the runtime itself. */
function bypassesIpcAdapter(file: string): boolean {
  const text = readFileSync(file, "utf8");
  return text.includes("@tauri-apps/api/core") || text.includes("__TAURI_INTERNALS__");
}

describe("ipc adoption", () => {
  it("reaches Tauri only through the shared adapter", () => {
    const bypasses = listSourceFiles()
      .filter((file) => toSrcRelative(file) !== IPC_MODULE)
      .filter(bypassesIpcAdapter)
      .map(toSrcRelative)
      .sort();

    expect(bypasses).toEqual([]);
  });

  it("reaches the catalog over HTTP only through the gateway transport", () => {
    const bypasses = listSourceFiles()
      .filter((file) => readFileSync(file, "utf8").includes("API_BASE_URL"))
      .map(toSrcRelative)
      .filter((file) => file !== HTTP_BASE_DEFINITION && file !== CATALOG_HTTP_TRANSPORT)
      .sort();

    expect(bypasses).toEqual([]);
  });
});
