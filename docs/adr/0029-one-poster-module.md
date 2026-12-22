# 29. One Poster module for the ImageSource chain, the CDN base and the placeholder

Date: 2026-12-22

Status: accepted

## Context

Every surface that showed a Release, an Episode or a Genre walked the ImageSource fields itself: `poster?.src || poster?.preview || ...`, with the `optimized` variants in a different order in almost every copy, then joined the CDN base by hand (or forgot to), then drew its own placeholder ("N/A", "#12", the release title, "Нет постера"). Eight call sites carried a copy. The order differed between them, a relative URL without a leading slash broke some, and alt text and accessible names were inconsistent.

## Decision

- `src/shared/ui/poster.tsx` is the one Poster module. Its interface is `source` (a `ReleasePreview`, which covers a Release and a bookmark snapshot, an `EpisodeItem`, or a raw `ImageSource`) plus `size` (`card`, `hero`, `row`), `alt`, and optional `className`, `loading` and `fallback`.
- The module owns the chain (`src` → `preview` → `optimized.src` → `optimized.preview` → `optimized.thumbnail` → `thumbnail`), the CDN join (absolute and `data:` URLs pass through, a relative path gets exactly one leading slash) and the placeholder (one gradient tile with a Film icon scaled by size, `role="img"` and an `aria-label` carrying the alt text).
- A failed image falls back to the optional fallback ImageSource, then to the placeholder.
- Features pass the domain object or image source they already hold (a Release, a bookmark snapshot, an Episode, or a Genre's image); they do not read the ImageSource fields or `CDN_BASE_URL` themselves.
- `size` (`card`, `hero`, `row`) is the placeholder scale for the surface's footprint; it does not set layout, which stays with the caller's container.
- `tests/test_poster.test.tsx` covers a full source, a preview-only source, an empty source, a relative URL, the Release and Episode shapes, placeholder consistency, fallback, and scans the features for hand-built chains.

## Consequences

- One place decides which image variant wins and how a missing poster looks; changing the order is one edit.
- Every placeholder is the same visual and the same accessible name, at every size.
- `formatPosterUrl` disappears from `releaseUtils`; the CDN base has a single consumer for images.
- A new surface reuses the size that matches its footprint instead of another chain.
