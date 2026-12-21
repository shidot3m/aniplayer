import { describe, expect, it, vi } from "vitest";
import { createCatalogApi } from "@/features/catalog/api/catalogApi";
import {
  type CatalogTransport,
  resilientCatalogTransport,
} from "@/features/catalog/api/catalogTransports";

/** A transport that answers every catalog operation with a label, so routing is observable. */
function fakeTransport(label: string): CatalogTransport {
  return {
    latestReleases: vi.fn(async () => [`${label}:latest`]),
    releaseDetails: vi.fn(async () => ({ id: label })),
    genres: vi.fn(async () => [`${label}:genres`]),
    genreReleases: vi.fn(async () => ({ data: [`${label}:genre`] })),
    releaseFranchises: vi.fn(async () => [`${label}:franchises`]),
    searchReleases: vi.fn(async () => [`${label}:search`]),
  };
}

/** A transport whose every operation fails with the given error. */
function brokenTransport(error: Error): CatalogTransport {
  const fail = async (): Promise<never> => {
    throw error;
  };
  return {
    latestReleases: vi.fn(fail),
    releaseDetails: vi.fn(fail),
    genres: vi.fn(fail),
    genreReleases: vi.fn(fail),
    releaseFranchises: vi.fn(fail),
    searchReleases: vi.fn(fail),
  };
}

describe("catalog transport policy", () => {
  it("prefers IPC inside Tauri and never asks HTTP", async () => {
    const ipc = fakeTransport("ipc");
    const http = fakeTransport("http");
    const transport = resilientCatalogTransport({ ipc, http, isTauri: () => true });

    await expect(transport.genres()).resolves.toEqual(["ipc:genres"]);
    expect(http.genres).not.toHaveBeenCalled();
  });

  it("falls back to HTTP when the IPC call fails, forwarding the arguments", async () => {
    const http = fakeTransport("http");
    const transport = resilientCatalogTransport({
      ipc: brokenTransport(new Error("ipc down")),
      http,
      isTauri: () => true,
    });

    await expect(transport.searchReleases("one piece")).resolves.toEqual(["http:search"]);
    expect(http.searchReleases).toHaveBeenCalledWith("one piece");
  });

  it("uses HTTP only in the browser", async () => {
    const ipc = fakeTransport("ipc");
    const http = fakeTransport("http");
    const transport = resilientCatalogTransport({ ipc, http, isTauri: () => false });

    await expect(transport.genres()).resolves.toEqual(["http:genres"]);
    expect(ipc.genres).not.toHaveBeenCalled();
  });

  it("surfaces the HTTP error when both adapters fail", async () => {
    const httpError = new Error("http down");
    const transport = resilientCatalogTransport({
      ipc: brokenTransport(new Error("ipc down")),
      http: brokenTransport(httpError),
      isTauri: () => true,
    });

    await expect(transport.genres()).rejects.toBe(httpError);
  });
});

describe("catalog api franchises", () => {
  it("orders a franchise's releases by sort_order, keeping unnumbered ones last and stable", async () => {
    const api = createCatalogApi({
      ...fakeTransport("ipc"),
      releaseFranchises: vi.fn(async () => [
        {
          id: "f1",
          franchise_releases: [
            { id: "tail-b" },
            { id: "second", sort_order: 2 },
            { id: "tail-a" },
            { id: "first", sort_order: 1 },
          ],
        },
      ]),
    });

    const [franchise] = await api.getReleaseFranchises(7);

    expect(franchise.franchise_releases?.map((item) => item.id)).toEqual([
      "first",
      "second",
      "tail-b",
      "tail-a",
    ]);
  });
});

describe("catalog api genre page", () => {
  it("normalizes the wrapped pagination into one page", async () => {
    const api = createCatalogApi({
      ...fakeTransport("ipc"),
      genreReleases: vi.fn(async () => ({
        data: [{ id: 1 }],
        meta: {
          pagination: { total: 45, count: 1, per_page: 30, current_page: 2, total_pages: 2 },
        },
      })),
    });

    await expect(api.getGenreReleasesPage(21, 2, 30)).resolves.toEqual({
      releases: [{ id: 1 }],
      pagination: { total: 45, count: 1, per_page: 30, current_page: 2, total_pages: 2 },
    });
  });

  it("keeps the IPC page shape: releases with a parsed pagination", async () => {
    const api = createCatalogApi({
      ...fakeTransport("ipc"),
      genreReleases: vi.fn(async () => ({
        releases: [{ id: 3 }],
        pagination: { total: 45, count: 1, per_page: 30, current_page: 2, total_pages: 2 },
      })),
    });

    await expect(api.getGenreReleasesPage(21, 2, 30)).resolves.toEqual({
      releases: [{ id: 3 }],
      pagination: { total: 45, count: 1, per_page: 30, current_page: 2, total_pages: 2 },
    });
  });

  it("defaults the pagination when the answer is a bare list", async () => {
    const api = createCatalogApi({
      ...fakeTransport("ipc"),
      genreReleases: vi.fn(async () => [{ id: 7 }]),
    });

    await expect(api.getGenreReleasesPage(21, 1, 30)).resolves.toEqual({
      releases: [{ id: 7 }],
      pagination: { total: 1, count: 1, per_page: 30, current_page: 1, total_pages: 1 },
    });
  });
});
