# 37. Landscape artwork and player accents

Date: 2026-12-26

Status: accepted

Supersedes: ADR-0021 (player accent colors only), ADR-0031 (glass filter and tint only)

## Context

The latest releases endpoint returns portrait posters. Stretching them across
the desktop carousel magnifies compression artifacts. The release details
endpoint also serves landscape covers and episode previews.

## Decision

Select up to six slides from the week in weekday order, preferring season
finales when a day has multiple airings. Fill gaps with the latest releases.
After the active slide settles for 180 ms, request its details through the
catalog cache. Refresh older entries missing the cover field. Prefer the first
usable background cover, then an episode preview. Limit portrait fallback
width to 560 CSS pixels. Sample the cover for the carousel accent and the
poster for the player, including playback opened directly from downloads.

Use the artwork accent for player selections and progress, and its soft
variant for small labels and chapter markers. Reserve crimson for errors
and destructive actions. Glass uses an SVG displacement map on the backdrop.
Its neutral center preserves details and its edges bend the image beneath
the controls. Use a denser tint for text-heavy dialogs and an opaque surface
for the preset list to prevent overlapping labels.

## Consequences

An uncached slide costs one details request. The rest of the catalog can
render immediately. The same details supply episodes for direct playback.
