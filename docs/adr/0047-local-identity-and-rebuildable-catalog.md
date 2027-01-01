# 0047. Use local identities and keep the catalog cache rebuildable

Status: Accepted for the target architecture. Extends [ADR 0044](0044-yummyanime-catalog-and-playback-providers.md), [ADR 0045](0045-dubs-and-episode-history.md) and [ADR 0046](0046-migration-backups-and-catalog-index.md).

## Context

An AniLiberty release can have no external ID. Two releases can also be
different recordings of the same season. An alias can survive a catalog
correction, and identical numbers in two catalogs can name unrelated titles.
Using any one remote ID as the library key would couple a viewer's history
to the availability and accuracy of that catalog.

## Decision

- Give each catalog entry a stable Aniplayer ID. Give each matched episode
  its own local identity within the entry. A provider video, an ordinal and
  a downloaded copy each serve different purposes and cannot stand in for
  that identity.
- Resolve an existing confirmed association first. For new associations,
  compare Shikimori IDs with year and type, then AniLiberty aliases with
  metadata, then title, year, type and episode count. Require an unambiguous
  match. Contradictory evidence stops automatic linking even if the alias
  matches. A weaker match cannot override that conflict. Never silently
  reassign history on a later refresh.
- Keep durable identities, confirmed associations, user preferences, library
  records and the download index in `data/aniplayer.db`. Put replaceable
  catalog responses, search indexes and unconfirmed candidates in
  `data/catalog.db`. Removing the latter must leave a usable library.
  Store poster files separately. Start with a 500 MB disk budget and retain
  bookmark artwork for offline use.
- Rust owns HTTP requests to providers, media resolution, storage and file
  access. TypeScript owns the rules for choosing a dub and provider and the
  existing React screens. Exchange typed results via the
  [IPC adapter](0022-one-ipc-adapter-for-webview-to-rust-calls.md). The
  [catalog gateway](0024-catalog-gateway-one-operation-per-method.md) keeps
  the browser development path separate from the desktop transport.

## Consequences

The two databases have independent lifetimes. Reconstruction of the catalog
can run offline from existing snapshots where available and resume online.
Restoring a library backup must never require a matching catalog backup.
The trade-off is an explicit mapping step and some unresolved entries.
When in doubt, keep the original playable release and its history accessible.

This decision makes no claim that any additional provider is playable in
WebView2. The [development plan](../catalog-upgrade-plan.md) requires evidence
before enabling each provider.
