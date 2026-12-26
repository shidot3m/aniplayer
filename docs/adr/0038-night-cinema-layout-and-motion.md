# 38. Night Cinema layout and motion

Date: 2026-12-26

Status: accepted

Supersedes: ADR-0018 (card motion), ADR-0021 (control layout and timing), ADR-0031 (heart field and motion values)

## Context

The desktop implementation used a viewport-sized heart field, fixed panels around every player control and hard cuts between screens. The Night Cinema reference measures the artwork against the page and groups controls directly over the video.

## Decision

Size the heart mask against the scrolling page. Keep poster type and episode count on the artwork and type and year below its title. Hovering a poster scales only its image inside a clipped frame.

Keep the header mounted. Fade the old screen for 150 ms and the next one in for 420 ms. Use a 340 ms navigation indicator, a 240 ms tab entrance and overlapping 180/260 ms schedule transitions. Respect reduced motion. The brief blur during a slide change is independent of the refraction used by floating menus.

Place episode metadata and timecodes above the timeline. Keep transport centered between release navigation and utilities. Only floating panels need a glass surface. Show episode artwork until video is ready and derive buffer progress from the media element. Offer the same four Anime4K presets in both settings surfaces.

## Consequences

The renderer keeps ownership of playback. The display can show catalog duration while waiting for media metadata without allowing seeks beyond the known media duration. A missing audience rating is omitted. The age classification cannot supply it.
