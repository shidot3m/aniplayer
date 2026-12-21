import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useFranchises } from "@/features/release/hooks/useFranchises";
import { API_BASE_URL } from "@/shared/lib/constants";

function jsonResponse(body: unknown): Response {
  return { ok: true, status: 200, json: async () => body } as Response;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("useFranchises", () => {
  it("loads franchises through the catalog gateway and orders their releases", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse([
        {
          id: "f1",
          name: "Серия",
          franchise_releases: [
            { id: "second", sort_order: 2 },
            { id: "first", sort_order: 1 },
          ],
        },
      ]),
    );
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useFranchises(7));

    await waitFor(() => expect(result.current.franchises).toHaveLength(1));
    expect(fetchMock).toHaveBeenCalledWith(`${API_BASE_URL}/anime/franchises/release/7`);
    expect(result.current.franchises[0].franchise_releases?.map((item) => item.id)).toEqual([
      "first",
      "second",
    ]);
    expect(result.current.isLoading).toBe(false);
  });
});
