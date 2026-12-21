# 24. Catalog gateway: one operation per catalog method behind IPC and HTTP transports

Date: 2026-12-22

Status: accepted

## Context

Catalog access was repeated at every consumer: `catalogStore`, `genreApi` and the franchises hook each sniffed `"__TAURI_INTERNALS__" in window`, imported `invoke` directly, and carried their own `invoke`-then-`fetch` fallback and response parsing. The transport policy, the AniLiberty URLs and the parsing of one answer lived in three places that could drift apart.

## Decision

- `src/features/catalog/api/catalogApi.ts` exposes one operation per catalog method: latest releases, release details, genres, genre page, franchises, search. Each operation parses its own answer, so a consumer receives catalog types, not raw payloads.
- The genre page is the one answer with an envelope (`{ data, meta.pagination }`); its pagination is normalized in that operation, once, and defaults from the releases and the requested limit.
- `catalogTransports.ts` is the transport seam: an IPC adapter over the shared IPC module (`call` from `src/shared/lib/ipc.ts`) and an HTTP adapter over `fetch`. The policy lives in one function: inside Tauri the IPC transport answers first and HTTP only when it fails; outside Tauri there is no backend to ask, so HTTP is the transport. Call sites never branch.
- `catalogStore` and the genre module call the gateway; `db_*` persistence goes through the shared IPC adapter. The genre race guard stays in `genreApi.ts`.
- The remaining consumers (franchises hook, `openPlayer`) use the same gateway since #96.

## Consequences

- Endpoint URLs, IPC command names, fallback policy and parsing each have one home; a new catalog method costs one transport method and one operation.
- The gateway is tested at its seam with fake transports, without Tauri, jsdom or network.
- `tests/test_ipc_call_sites.test.ts` keeps no catalog exceptions since #96: no source file outside the gateway imports `invoke` or the HTTP base.
