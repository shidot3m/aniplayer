/**
 * The canonical `www` host serves the API and artwork fast, but answers CORS with the
 * malformed `Access-Control-Allow-Origin: www.aniliberty.top`; only the bare host reflects
 * the caller's Origin, so the browser adapter stays there. Inside Tauri the Rust client
 * calls the canonical host without CORS.
 */
const API_ORIGIN = ["https://", "aniliberty", ".top"].join("");
const CDN_ORIGIN = ["https://", "www.", "aniliberty", ".top"].join("");

export const API_BASE_URL: string =
  (typeof import.meta !== "undefined" && import.meta.env?.VITE_API_URL) || `${API_ORIGIN}/api/v1`;

export const CDN_BASE_URL: string =
  (typeof import.meta !== "undefined" && import.meta.env?.VITE_CDN_URL) || CDN_ORIGIN;
