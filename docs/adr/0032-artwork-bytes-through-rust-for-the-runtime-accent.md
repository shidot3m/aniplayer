# 32. Artwork bytes through Rust for the runtime accent

Date: 2026-12-22

Status: accepted. Amends ADR 0029: the ImageSource field vocabulary and the CDN join move to `shared/lib` (`imageSource.ts`, `imageUrl.ts`), so the Poster and the artwork palette read them from one place; the Poster still owns the display choice, the fallback and the placeholder. Amended 2026-12-23 ([#117](https://github.com/shidot3m/aniplayer/issues/117)): the home hero has landed and consumes the hook too.

## Context

ADR 0031 made the accent a runtime value (`--accent` / `--accent-soft` on `:root`, 600 ms transition) taken from artwork, and issue #110 delivers the module that computes it. The obvious implementation - draw the poster into a canvas and read its pixels - is impossible in the WebView: neither the AniLiberty API nor its CDN sends CORS headers, so a cross-origin image taints the canvas and `getImageData` refuses. The page also cannot fetch the image itself for the same reason.

The remaining path is Rust, which already owns the AniLiberty client and has no CORS to obey. Two constraints shape it: the URL comes from catalog data and must not become an SSRF primitive, and a large "background" artwork crossing IPC for a handful of colors is wasted memory and time.

## Decision

- **One command, `api_artwork_bytes(url)`.** `src-tauri/src/api/artwork.rs` owns the policy, `commands/api.rs` stays a thin adapter, and the command is registered with the others in `lib.rs`.
- **The URL policy is an allowlist, not a prefix.** Only `https` URLs on the configured CDN base's exact host, port and path prefix are accepted; userinfo is rejected. Hosts are compared field by field, so `aniliberty.top.example.com` never passes. Redirects are re-checked against the same allowlist and stop after three.
- **Bounded work.** A 10 s request timeout, a 4 MiB per-image cap enforced while streaming (a lying `Content-Length` cannot allocate past it), and a byte-bounded LRU cache keyed by URL (24 MiB), so memory stays bounded whatever the CDN answers.
- **Typed errors.** `ArtworkError` serializes as `{ code, message }` with a stable code per variant (`invalid_url`, `not_https`, `not_allowed`, `request`, `timeout`, `too_large`, `http_status`).
- **Raw bytes, not a JSON array.** The command returns `tauri::ipc::Response`, so the WebView receives an `ArrayBuffer` instead of a number array several times its size.
- **Palette in the shared layer.** `shared/lib/artworkPalette.ts` holds the pure math (4-bit-per-channel quantization, then the prototype's score over saturation, mid lightness and share) and the browser-only Blob → canvas seam; `shared/lib/theme.ts` writes the accent pair to `:root` and caches palettes by URL (64 entries); `shared/lib/artworkTheme.ts` is the hook that calls the command and falls back quietly. It lives in `shared` because a feature cannot be imported from `shared`.
- **Small poster first.** The palette source order is `optimized.preview` → `preview` → `optimized.thumbnail` → `thumbnail` → `optimized.src` → `src`: the full artwork ("background") is the last resort, never the first IPC payload.
- **Quiet fallback.** Outside Tauri, or when the artwork cannot be read, the current accent stays - the amber of the stylesheet on first load - and nothing is logged as an error.
- **Wired where the hero exists.** `ReleaseHero` consumes the hook now; the home hero does not exist yet (#111 builds it) and consumes the same hook when it lands.

## Considered options

- **Draw the CDN image directly into a canvas** - rejected: no CORS headers, so the canvas is tainted and the palette cannot be read.
- **Fetch the image in the WebView** - rejected for the same reason; only Rust can read the CDN without CORS.
- **Decode the image and return a dominant color from Rust** - rejected: it duplicates the browser's decoder in Rust and moves the palette math out of TypeScript, where fixed-color fixtures test it cheaply.
- **Return `Vec<u8>` as JSON** - rejected: an array of numbers is several times the payload and costs the WebView a parse of every byte; the raw IPC response is the same bytes.
- **Prefix-match the allowlist** - rejected: a string prefix accepts `https://aniliberty.top.evil.example`; parsed host, scheme and port do not.
- **Cache in Rust only, or in the frontend only** - rejected: Rust avoids re-downloading, the frontend avoids a round trip and repaints a cached palette before the screen paints.
- **Fetch the full background image first** - rejected: it is the largest payload for the same hue, and the small poster answers the palette.

## Consequences

- The accent follows the Release's artwork on the Release page; the home hero reuses the hook when #111 lands.
- `ANILIBERTY_CDN_URL` must name the same origin as the frontend's `VITE_CDN_URL` when either is overridden; both default to `https://www.aniliberty.top` (ADR 0041).
- The Rust cache is per process and bounded; the palette cache is per session and windowed.
- `tests/test_artwork.rs` covers the allowlist, the size limit and cache eviction; `tests/test_artwork_palette.test.ts` covers quantization and the accent pair on fixed colors; `tests/test_artwork_theme.test.tsx` covers source order, cached repaint and the quiet fallback.

## Amendment (2026-12-23, [#117](https://github.com/shidot3m/aniplayer/issues/117))

The home hero has landed and `HeroCarousel` consumes `useArtworkTheme(activeRelease?.poster)` exactly as `ReleaseHero` does, so the "wired where the hero exists" consequence is closed. The quiet fallback is unchanged.
