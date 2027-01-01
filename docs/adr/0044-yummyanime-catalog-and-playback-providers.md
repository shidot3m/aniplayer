# 0044. One YummyAnime catalog and multiple playback providers

Status: Accepted for the target architecture. The shipped app still uses AniLiberty alone.

## Context

The current Release represents both a catalog item and an AniLiberty edition.
That works until two editions belong to one card, or several providers carry
the same dub. For example, AniLiberty releases 406 and 9782 cover the first
season of Code Geass with different recordings. Giving each recording its own
card would also split bookmarks and watch history.

## Decision

Use the [YummyAnime API](https://api.yani.tv/swagger) for the catalog, cards,
search, genres and listings of available translations and providers. Use the
[AniLiberty API](https://www.aniliberty.top/api/docs/v1) directly for its
releases and episode streams. This keeps catalog browsing independent of
provider lookups and avoids a separate Shikimori API integration.

Aniplayer selects a provider for the chosen episode and translation and plays
the result in its own player. One local library holds the bookmark for the
catalog entry and watch history for its episodes. Changing the provider or
dub must never create a second card or duplicate the same episode in history.

| Integration order | Playback provider | Discovered through | Status in Aniplayer   |
| ----------------- | ----------------- | ------------------ | --------------------- |
| 1                 | AniLiberty        | AniLiberty         | Existing HLS playback |
| 2                 | CVH               | YummyAnime         | Planned               |
| 3                 | Aksor             | YummyAnime         | Planned               |
| 4                 | Kodik             | YummyAnime         | Planned               |
| 5                 | Alloha            | YummyAnime         | Planned               |

This order schedules engineering work. The preferred provider at playback
time remains open.

## Consequences

- YummyAnime becomes a dependency for fresh catalog data. Its video listing
  identifies an embedded player. An iframe URL alone proves neither playback
  in Aniplayer nor support for downloads or Anime4K.
- A provider's video ID identifies a particular offering. An AniLiberty alias
  can miss a second edition, and external IDs can disagree. The mapping and
  migration rules for existing bookmarks, history and downloads remain open.
- [ADR 0024](0024-catalog-gateway-one-operation-per-method.md) still governs
  catalog access. The gateway will need to separate catalog metadata from
  provider-specific playback data.
- [ADR 0013](0013-hls-only-delivery-drops-bittorrent.md) requires HLS and
  [ADR 0014](0014-webview-is-the-only-playback-backend.md) specifies hls.js
  in the WebView. Direct MP4 playback would require a separate decision
  revisiting those constraints. This decision leaves both in force.
