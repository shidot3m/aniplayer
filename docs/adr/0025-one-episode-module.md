# 25. One Episode module for duration, completion, Quality and the offline projection

Date: 2026-12-22

Status: accepted

## Context

The rules that describe an Episode were repeated wherever an Episode was shown or stored. The 24-minute default (`1440`) was spelled in the catalog store, Continue Watching, the player controllers and the downloads view; the 90% completion threshold existed only in `saveWatchProgress`, while Continue Watching trusted whatever `is_completed` flag was stored. The offline library built a fake Episode whose `hls_1080`, `hls_720` and `hls_480` all pointed at the same Offline playlist, so one file pretended to be three tiers. Quality and source resolution lived in the player's defaults module, and the download path re-derived them with its own `hls_1080 || hls_720 || hls_480` chains and a hard-coded `"1080p"`.

## Decision

- `src/shared/lib/episode.ts` is the one Episode module in the shared layer. It declares the default duration, the completion threshold, and the rules that read them: `effectiveDuration`, `isCompleted`, `historyEntryOf`, `watchedHistoryEntryOf`, `getAvailableQualities`, `hasEpisodeSource`, `resolveEpisodeQuality`, `pickEpisodeSource`, `episodeSourceOf`, `qualityOf` and `offlineOf`.
- Stores and UI project through the module instead of carrying their own numbers: Watch progress and the manual watched toggle build History entries with it, Continue Watching treats an entry as finished when its flag says so or when its position crosses the same threshold, and the player and the downloader resolve Quality and source through it.
- `offlineOf(meta)` returns an Episode with exactly one real source, the Offline playlist, filed under the Quality that was downloaded (`1080p`, `720p` or `480p`; an unknown stored value falls back to `720p`, the same neutral tier the Quality rule uses). It invents no duration: the media element reports the real one.
- A source-scan test keeps the default duration from reappearing outside the module.

## Consequences

- The completion threshold, the default duration and the source fallback each have one home; a new rule costs one function, not a sweep of call sites.
- Continue Watching and stored Watch progress agree even for rows written before the threshold moved.
- A Downloaded episode plays as one honest tier instead of a triple, and its stored Quality is what the downloader recorded, not a constant.
- Existing downloads with a legacy Quality string still play; they are shown under the 720p tier.
