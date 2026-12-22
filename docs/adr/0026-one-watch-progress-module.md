# 26. One Watch progress module for watched-ness and the Next Episode

Date: 2026-12-22

Status: accepted

## Context

Watched-ness was decided in five places. The release card, the release page, the hero's start button and `isReleaseWatched` each rebuilt "every Episode has a completed History entry"; the player overlay built a watched-id set scoped to its Release; the downloads view built one from all History, keyed by Episode id alone, so a completed Episode of one Release lit up a downloaded row of another. Continue Watching additionally accepted an entry as finished when its position crossed the 90% threshold, while the other call sites trusted the stored flag alone.

The Next Episode was chosen separately in three places: the release card's `useStartEpisode` (resume, then after the last watched, then a rewatch), Continue Watching (its own copy of the same walk), and the player (advance by array index in two code paths — the store's near-end trigger and the controllers' ended/next handler). The player could therefore replay an Episode the other two would have skipped.

Continue Watching also filled a missing duration with the 24-minute Episode default, so a history row without a duration showed a progress percentage computed against a made-up length.

## Decision

- `src/shared/lib/watchProgress.ts` is the one Watch progress module in the shared layer. It declares `historyIsCompleted` (the stored flag or the Episode module's one completion threshold), `watchedEpisodeIds`, `isEpisodeWatched`, `historyEntryFor`, `areAllEpisodesWatched`, and the two selectors that return a `WatchTarget` (`episode`, `startPosition`, `intent`): `nextWatchTarget` for "what to watch next" and `followingWatchTarget` for "what comes after this Episode".
- Every call site reads watched-ness through the module, and the Release id always takes part. The release card, the release page, the hero button, the player drawer and the downloads view no longer compare History entries themselves; `isReleaseWatched` keeps only the Bookmark category rule beside the module's verdict.
- The release card and Continue Watching read `nextWatchTarget`; the player's near-end trigger and its next control read `followingWatchTarget`, so an Episode already watched is skipped on auto-advance exactly as it is skipped on the home screen. A fully watched Release is offered as a rewatch by the release card and leaves Continue Watching.
- Continue Watching shows only the stored or the catalog duration, never the default, and a zero duration shows no percentage rather than one computed against an invented length.
- A source-scan test keeps the completion flag from being read outside the module, the types, and the History builders.

## Consequences

- The completion threshold, the Release scoping and the Next Episode rule each have one home; a new surface asks the module instead of copying the walk.
- Downloaded rows can no longer inherit another Release's watched badge, and the player's advance agrees with the card and the home carousel.
- Continue Watching can no longer show a plausible-looking progress bar for an Episode whose real duration is unknown.
