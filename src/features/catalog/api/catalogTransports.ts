import { API_BASE_URL } from "@/shared/lib/constants";
import { call, inTauri } from "@/shared/lib/ipc";

/**
 * What the catalog gateway needs from a backend: one method per catalog operation,
 * answering the raw payload. Parsing belongs to the gateway, so an adapter only moves bytes.
 */
export interface CatalogTransport {
  latestReleases(limit: number): Promise<unknown>;
  releaseDetails(idOrAlias: string): Promise<unknown>;
  genres(): Promise<unknown>;
  genreReleases(genreId: number, page: number, limit: number): Promise<unknown>;
  releaseFranchises(releaseId: number): Promise<unknown>;
  searchReleases(query: string): Promise<unknown>;
  scheduleWeek(): Promise<unknown>;
}

async function getJson(path: string): Promise<unknown> {
  const response = await fetch(`${API_BASE_URL}${path}`);
  if (!response.ok) throw new Error(`Catalog request failed (${response.status}): ${path}`);
  return response.json();
}

/** Browser adapter: outside Tauri the AniLiberty HTTP API is the only backend. */
function httpCatalogTransport(): CatalogTransport {
  return {
    latestReleases: (limit) => getJson(`/anime/releases/latest?limit=${limit}`),
    releaseDetails: (idOrAlias) => getJson(`/anime/releases/${idOrAlias}`),
    genres: () => getJson("/anime/genres"),
    genreReleases: (genreId, page, limit) =>
      getJson(`/anime/genres/${genreId}/releases?page=${page}&limit=${limit}`),
    releaseFranchises: (releaseId) => getJson(`/anime/franchises/release/${releaseId}`),
    searchReleases: (query) => getJson(`/app/search/releases?query=${encodeURIComponent(query)}`),
    scheduleWeek: () => getJson("/anime/schedule/week"),
  };
}

/** Tauri adapter: the Rust catalog client over the shared IPC adapter. */
function ipcCatalogTransport(): CatalogTransport {
  return {
    latestReleases: (limit) => call("api_get_latest_releases", { limit }),
    releaseDetails: (idOrAlias) => call("api_get_release", { idOrAlias }),
    genres: () => call("api_get_genres"),
    genreReleases: (genreId, page, limit) =>
      call("api_get_genre_releases", { genreId, page, limit }),
    releaseFranchises: (releaseId) => call("api_get_release_franchises", { releaseId }),
    searchReleases: (query) => call("api_search_releases", { query }),
    scheduleWeek: () => call("api_get_schedule_week"),
  };
}

/**
 * The one transport policy: inside Tauri the IPC adapter answers first and HTTP only when it
 * fails; outside Tauri there is no backend to ask, so HTTP is the transport. Call sites never
 * see this choice.
 */
export function resilientCatalogTransport(options: {
  ipc: CatalogTransport;
  http: CatalogTransport;
  isTauri: () => boolean;
}): CatalogTransport {
  const { ipc, http, isTauri } = options;
  const route = <A extends unknown[], R>(
    overIpc: (...args: A) => Promise<R>,
    overHttp: (...args: A) => Promise<R>,
  ): ((...args: A) => Promise<R>) => {
    return async (...args) => {
      if (!isTauri()) return overHttp(...args);
      try {
        return await overIpc(...args);
      } catch (error) {
        console.warn("Catalog IPC failed, falling back to HTTP:", error);
        return overHttp(...args);
      }
    };
  };

  return {
    latestReleases: route(ipc.latestReleases, http.latestReleases),
    releaseDetails: route(ipc.releaseDetails, http.releaseDetails),
    genres: route(ipc.genres, http.genres),
    genreReleases: route(ipc.genreReleases, http.genreReleases),
    releaseFranchises: route(ipc.releaseFranchises, http.releaseFranchises),
    searchReleases: route(ipc.searchReleases, http.searchReleases),
    scheduleWeek: route(ipc.scheduleWeek, http.scheduleWeek),
  };
}

/**
 * The transport the gateway ships with. The runtime is read per call, as the catalog store
 * did before: the same module serves the Tauri shell and the plain browser.
 */
export function defaultCatalogTransport(): CatalogTransport {
  return resilientCatalogTransport({
    ipc: ipcCatalogTransport(),
    http: httpCatalogTransport(),
    isTauri: inTauri,
  });
}
