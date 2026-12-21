import type { GenreReleasesPage } from "@/shared/types";
import { catalogApi } from "../api/catalogApi";

const GENRE_PAGE_SIZE = 30;

let requestSeq = 0;

/** What one genre page request settled to; only the newest request is ever applied. */
export type GenrePageOutcome =
  | { status: "applied"; page: GenreReleasesPage }
  | { status: "failed"; error: unknown }
  | { status: "stale" };

/**
 * Loads one genre page and reports its outcome. Every call supersedes the previous one, so a
 * slow answer landing after a newer request is stale and never applied.
 */
export async function fetchGenrePage(genreId: number, page: number): Promise<GenrePageOutcome> {
  requestSeq += 1;
  const requestId = requestSeq;
  try {
    const result = await catalogApi.getGenreReleasesPage(genreId, page, GENRE_PAGE_SIZE);
    return requestId === requestSeq ? { status: "applied", page: result } : { status: "stale" };
  } catch (error) {
    return requestId === requestSeq ? { status: "failed", error } : { status: "stale" };
  }
}

/** Makes every in-flight genre request stale, e.g. when the selected genre changes. */
export function invalidateGenreRequests(): void {
  requestSeq += 1;
}
