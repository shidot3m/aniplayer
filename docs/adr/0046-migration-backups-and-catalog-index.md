# 0046. Back up the library before schema migrations and index search data locally

Status: Accepted for the target architecture. Extends [ADR 0004](0004-sqlite-local-first-store.md).

## Context

Aniplayer can replace its executable without touching the library
([ADR 0043](0043-versioned-releases-and-silent-self-update.md)). The catalog
upgrade also needs to preserve existing associations between bookmarks,
episodes and downloaded files across schema changes. Losing that information
would force viewers to reconstruct their library.

YummyAnime supports only some of the desired search filters. Applying the
others to the first result page would hide matches on later pages. Querying
another catalog would introduce a third dependency and another mapping.

## Decision

- Before each migration of an existing library, create a consistent SQLite
  backup of the pre-migration state. Keep the three most recent successful
  migration backups. A failed backup must leave the library and prior backups
  intact. Do not start the migration if the backup fails.
- Keep backups tied to schema changes. A routine launch, executable replacement
  or catalog refresh does not rotate them. Preserve the recovery path for
  legacy `aniplayer.pre-update.db` files.
- Build a local SQLite index incrementally in the background for themes,
  episode duration and original source. Use the two APIs in
  [ADR 0044](0044-yummyanime-catalog-and-playback-providers.md). Keep
  replaceable catalog data separate from user-owned state so that rebuilding
  the index cannot erase watch history or invalidate downloads.

## Consequences

Filter coverage can be incomplete while the index grows. Distinguish missing
metadata from a confirmed mismatch and avoid claiming exhaustive results
until coverage is known. Search must remain usable during indexing.

Verify upgrades from populated copies, including a failed backup, an interrupted
migration, a repeated launch and four successive migrations. The fourth must
leave three readable snapshots. Database backups cover download records. The
media files remain in place.
