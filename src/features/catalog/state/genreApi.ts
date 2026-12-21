export const GENRE_PAGE_SIZE = 30;

let requestSeq = 0;

/** Opens one genre page request and returns its id, so a stale answer can be recognized. */
export function beginGenreRequest(): number {
  requestSeq += 1;
  return requestSeq;
}

/** Makes every in-flight genre request stale, e.g. when the selected genre changes. */
export function invalidateGenreRequests(): void {
  requestSeq += 1;
}

export function isLatestGenreRequest(requestId: number): boolean {
  return requestId === requestSeq;
}
