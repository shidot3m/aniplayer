import type {
  EpisodeItem,
  FranchiseItem,
  FranchiseReleaseItem,
  GenreItem,
  GenreReleasesPage,
  Release,
  ScheduleRelease,
  ScheduleWeekEntry,
} from "@/shared/types";
import { type CatalogTransport, defaultCatalogTransport } from "./catalogTransports";

/** What catalog consumers see: one parsed operation per catalog method. */
export interface CatalogApi {
  getLatestReleases(limit: number): Promise<Release[]>;
  getRelease(idOrAlias: string): Promise<Release>;
  getGenres(): Promise<GenreItem[]>;
  getGenreReleasesPage(genreId: number, page: number, limit: number): Promise<GenreReleasesPage>;
  getReleaseFranchises(releaseId: number): Promise<FranchiseItem[]>;
  searchReleases(query: string): Promise<Release[]>;
  scheduleWeek(): Promise<ScheduleWeekEntry[]>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * The catalog answers lists bare or in a `{ data, meta }` paginated envelope; a non-list
 * is an empty catalog, not a crash.
 */
function parseList<T>(data: unknown): T[] {
  if (Array.isArray(data)) return data as T[];
  if (isRecord(data) && Array.isArray(data.data)) return data.data as T[];
  return [];
}

function parseRelease(data: unknown): Release {
  if (!isRecord(data)) throw new Error("Catalog answered release details without an object");
  return data as unknown as Release;
}

/** The genre page is the one answer with an envelope: its pagination is normalized here, once. */
function parseGenreReleasesPage(data: unknown, limit: number): GenreReleasesPage {
  const wrapped = isRecord(data)
    ? (data as {
        data?: Release[];
        meta?: { pagination?: Partial<GenreReleasesPage["pagination"]> };
        releases?: Release[];
        pagination?: Partial<GenreReleasesPage["pagination"]>;
      })
    : null;
  const releases = Array.isArray(data)
    ? (data as Release[])
    : (wrapped?.releases ?? wrapped?.data ?? []);
  const pagination = wrapped?.pagination ?? wrapped?.meta?.pagination;
  return {
    releases,
    pagination: {
      total: pagination?.total ?? releases.length,
      count: pagination?.count ?? releases.length,
      per_page: pagination?.per_page ?? limit,
      current_page: pagination?.current_page ?? 1,
      total_pages: pagination?.total_pages ?? 1,
    },
  };
}

/**
 * The catalog returns a Franchise's Releases in storage order; `sort_order` is the
 * chronological position the Franchise means. Unnumbered Releases keep their order at the end.
 */
function orderFranchiseReleases(franchises: FranchiseItem[]): FranchiseItem[] {
  const position = (item: FranchiseReleaseItem) => item.sort_order ?? Number.MAX_SAFE_INTEGER;
  return franchises.map((franchise) =>
    franchise.franchise_releases
      ? {
          ...franchise,
          franchise_releases: [...franchise.franchise_releases].sort(
            (a, b) => position(a) - position(b),
          ),
        }
      : franchise,
  );
}

/**
 * The week answers as an envelope of airings; a bare list is accepted too. Each airing is
 * normalized so the UI never reads a missing field: a Release, the Episode shown or owed,
 * and the flags the API leaves optional all arrive as null instead of undefined.
 */
function parseScheduleWeek(data: unknown): ScheduleWeekEntry[] {
  const payload = isRecord(data) ? (data as { data?: unknown }).data : data;
  if (!Array.isArray(payload)) return [];
  return payload.filter(isRecord).map((raw) => ({
    release: isRecord(raw.release) ? (raw.release as unknown as ScheduleRelease) : null,
    full_season_is_released:
      typeof raw.full_season_is_released === "boolean" ? raw.full_season_is_released : null,
    published_release_episode: isRecord(raw.published_release_episode)
      ? (raw.published_release_episode as unknown as EpisodeItem)
      : null,
    next_release_episode_number:
      typeof raw.next_release_episode_number === "number" ? raw.next_release_episode_number : null,
  }));
}

/** The gateway itself: operations over one transport, each parsing its own answer. */
export function createCatalogApi(transport: CatalogTransport): CatalogApi {
  return {
    getLatestReleases: async (limit) => parseList<Release>(await transport.latestReleases(limit)),
    getRelease: async (idOrAlias) => parseRelease(await transport.releaseDetails(idOrAlias)),
    getGenres: async () => parseList<GenreItem>(await transport.genres()),
    getGenreReleasesPage: async (genreId, page, limit) =>
      parseGenreReleasesPage(await transport.genreReleases(genreId, page, limit), limit),
    getReleaseFranchises: async (releaseId) =>
      orderFranchiseReleases(
        parseList<FranchiseItem>(await transport.releaseFranchises(releaseId)),
      ),
    searchReleases: async (query) => parseList<Release>(await transport.searchReleases(query)),
    scheduleWeek: async () => parseScheduleWeek(await transport.scheduleWeek()),
  };
}

/** The gateway catalog code calls; the transport is chosen inside it, never at the call site. */
export const catalogApi: CatalogApi = createCatalogApi(defaultCatalogTransport());
