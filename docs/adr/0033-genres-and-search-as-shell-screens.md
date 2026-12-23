# 33. Genres and Search are their own shell screens

Date: 2026-12-23

Status: accepted. Amends ADR 0018's screen composition and ADR 0031's Header chrome: the shell gains the `genres` and `search` screens, and the Header's search field stops being a filter trigger for the home grid.

## Context

The shell showed one genre at a time (`genre`) reached from genre tiles at the bottom of the home screen, and the Header's search field debounced into `performSearch`, filling `searchResults` that no screen rendered: typing silently switched back to home. Issue #112 and the approved night-cinema prototype (`_evidence/design/night-cinema/`) give Genres and Search their own screens and make the Header the navigation chrome: Каталог / Жанры / Закладки / Загрузки with a sliding indicator, search and settings.

## Decision

- **The shell knows both screens.** `Screen` in `src/shared/lib/shell.ts` gains `genres` and `search`. `RootScreen` stays `Exclude<Screen, "details">`, so the existing back-navigation policy returns from details to either of them without a second memory.
- **Genres owns the tiles.** The genre grid leaves the home screen for the `genres` screen. A tile selects the genre and opens the existing `genre` screen; its back returns to the grid, not to home. `GenreSelector` is a tile grid again, not a home section.
- **Search is its own list.** The Header field is a trigger outside the search screen and the query editor on it. The debounced query calls `performSearch`, which still asks the Catalog gateway (`catalogApi.searchReleases`) - the transport policy is untouched. `SearchView` is the only screen that renders `searchResults`; the home grid reads only `latestReleases`, so a query can never filter it.
- **The Header is chrome, not state.** Links name their screens, `SlidingIndicator` sits under the current link (`genre` keeps Жанры current), and screens without a link (`search`, `details`) fade the indicator out. The field holds no local query state: the catalog store owns the query and the results.
- **Feature ownership is unchanged.** `GenresView` and `SearchView` live in the catalog feature and are exported through its `index.ts`; `GenreSelector` stays internal to it, and `useCatalogSearch` is the catalog's debounced query behavior the Header consumes. `src/app` only composes them. No feature imports another feature's internals.

## Considered options

- **Keep the genre tiles on home and add only a search screen** - rejected: the prototype and the issue treat Genres as a browsing surface of its own, and home already carries the hero, continue-watching, the catalog grid and the week schedule.
- **Filter the home grid by the Header query** - rejected: one grid with two meanings hides which list is on screen, and the acceptance criteria forbid home filtering outright.
- **Keep the debounced search in the Header and render results anywhere** - rejected: the Header would own catalog query state and the results would leak onto unrelated screens.
- **A router for the new screens** - rejected: the shell store is the single screen authority ([GLOSSARY](../../GLOSSARY.md) Shell), and the app is a desktop shell with no URLs.

## Consequences

- Back from details returns to Genres or Search because both are `RootScreen`s; `tests/test_shell_navigation.test.tsx` holds that.
- `GenreSelector` stops being a public catalog surface; `GenresView` and `SearchView` join the barrel.
- `tests/test_app_navigation.test.tsx` covers Genres → Genre → Genres and the search round trip through the mocked gateway; `tests/test_catalog_ui.test.tsx` covers the two views and keeps the home grid unfiltered.
