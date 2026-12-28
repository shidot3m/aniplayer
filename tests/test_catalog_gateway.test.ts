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
    scheduleWeek: vi.fn(async () => ({ data: [`${label}:schedule`] })),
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
    scheduleWeek: vi.fn(fail),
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

  it("routes the schedule week through the same policy as every operation", async () => {
    const ipc = fakeTransport("ipc");
    const http = fakeTransport("http");
    const insideTauri = resilientCatalogTransport({ ipc, http, isTauri: () => true });
    const browser = resilientCatalogTransport({ ipc, http, isTauri: () => false });

    await expect(insideTauri.scheduleWeek()).resolves.toEqual({ data: ["ipc:schedule"] });
    expect(http.scheduleWeek).not.toHaveBeenCalled();
    await expect(browser.scheduleWeek()).resolves.toEqual({ data: ["http:schedule"] });
  });
});

describe("catalog api latest releases", () => {
  it("unwraps the paginated envelope and keeps a bare list", async () => {
    const wrapped = createCatalogApi({
      ...fakeTransport("ipc"),
      latestReleases: vi.fn(async () => ({
        data: [{ id: 1 }, { id: 2 }],
        meta: { pagination: { current_page: 1, total_pages: 1 } },
      })),
    });
    const bare = createCatalogApi({
      ...fakeTransport("ipc"),
      latestReleases: vi.fn(async () => [{ id: 3 }]),
    });

    await expect(wrapped.getLatestReleases(24)).resolves.toEqual([{ id: 1 }, { id: 2 }]);
    await expect(bare.getLatestReleases(24)).resolves.toEqual([{ id: 3 }]);
  });

  it("treats a non-list answer as an empty catalog", async () => {
    const api = createCatalogApi({
      ...fakeTransport("ipc"),
      latestReleases: vi.fn(async () => ({ unexpected: true })),
    });

    await expect(api.getLatestReleases(24)).resolves.toEqual([]);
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

describe("catalog api schedule week", () => {
  it("unwraps the schedule envelope and normalizes every entry", async () => {
    const api = createCatalogApi({
      ...fakeTransport("ipc"),
      scheduleWeek: vi.fn(async () => ({
        data: [
          {
            release: {
              id: 5,
              name: { main: "Пламенный" },
              publish_day: { value: 1, description: "Понедельник" },
            },
            next_release_episode_number: 3,
          },
          { release: null, next_release_episode_number: null },
          "junk",
        ],
      })),
    });

    await expect(api.scheduleWeek()).resolves.toEqual([
      {
        release: {
          id: 5,
          name: { main: "Пламенный" },
          publish_day: { value: 1, description: "Понедельник" },
        },
        full_season_is_released: null,
        published_release_episode: null,
        next_release_episode_number: 3,
      },
      {
        release: null,
        full_season_is_released: null,
        published_release_episode: null,
        next_release_episode_number: null,
      },
    ]);
  });

  it("accepts a bare list and answers an empty week for anything else", async () => {
    const bare = createCatalogApi({
      ...fakeTransport("ipc"),
      scheduleWeek: vi.fn(async () => [{ release: { id: 9, name: { main: "Bare" } } }]),
    });
    const junk = createCatalogApi({
      ...fakeTransport("ipc"),
      scheduleWeek: vi.fn(async () => "not a schedule"),
    });

    await expect(bare.scheduleWeek()).resolves.toHaveLength(1);
    await expect(bare.scheduleWeek()).resolves.toMatchObject([
      { release: { id: 9 }, next_release_episode_number: null },
    ]);
    await expect(junk.scheduleWeek()).resolves.toEqual([]);
  });
});
