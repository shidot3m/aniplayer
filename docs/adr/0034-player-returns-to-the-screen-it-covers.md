# 34. The player returns to the screen it covers

Date: 2026-12-23

Status: accepted.

## Context

The player opens over whatever the shell was showing - Home, Genres, a Genre, Search, Bookmarks, Downloads or Release details - and while it is open it takes the whole window: `App` renders the player instead of the shell. The back arrow still needs a destination, and the night-cinema prototype keeps a separate `playerFrom` field for it. A second copy of the current screen can drift: the shell can navigate while the field is stale, and two sources answer the same question.

## Decision

- **The player is not a shell screen.** `Screen` in `src/shared/lib/shell.ts` stays the seven catalog surfaces; the player is a mode above them, owned by `playerStore.isPlayerOpen`.
- **Opening the player changes no shell state.** The active screen and `previousScreen` are exactly what they were, so closing the player is the whole back policy: the arrow calls `closePlayer()` and the shell underneath is already the origin.
- **No `playerFrom` field.** The origin is `activeScreen` itself; nothing copies it.
- **One explicit departure.** «К релизу» calls `showDetails()` before closing, because the user asked for the Release page, not the origin. `showDetails` restores details without touching `previousScreen`, which stays the memory of where details was opened from.
- **Auto-advance keeps the player open.** Moving to the next Episode is a player-internal change, not a navigation.

## Considered options

- **A `playerFrom` field, as the prototype has** - rejected: it duplicates `activeScreen` and can go stale.
- **Adding `player` to `Screen`** - rejected: the shell would have to remember a screen to return to, and `RootScreen`/details back-navigation would need a second memory.
- **Always returning Home** - rejected: it throws away where the user was, and the Downloads or Bookmarks screen is a frequent origin.

## Consequences

- `tests/test_player_return_to_source.test.tsx` holds the policy for Home, Bookmarks, Downloads and Release details, and that «К релизу» still goes to details.
- `previousScreen` keeps one meaning: the screen details was opened from.
