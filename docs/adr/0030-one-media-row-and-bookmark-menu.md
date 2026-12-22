# 30. One MediaRow and one BookmarkMenu for the shared row and menu surfaces

Date: 2026-12-22

Status: accepted

## Context

Rows that show an Episode, a Download or a Continue Watching entry repeated the same layout by hand: a leading visual, a title line with a badge cluster, a metadata line and trailing actions. Each copy styled its own watched, Quality and interrupted badges, so the same fact looked different on every surface, and a new row had to re-derive the whole shape. The Bookmark category menu was copied in the release card and the release hero: each walked `CATEGORY_NAMES` and re-implemented the toggle rule (picking the current category removes the Bookmark), with different accessible names.

## Decision

- `src/shared/ui/media-row.tsx` is the one horizontal row: leading `media`, `title`, a typed `badges` list (`neutral`, `success`, `warning`, `accent`), `meta`, trailing `actions`, optional extra `children`, and an optional whole-row action button with `ariaLabel`, `current` and `disabled`. Surfaces pass their container styling through `className`.
- `src/shared/ui/bookmark-menu.tsx` is the one Bookmark menu: it walks `CATEGORY_NAMES`, owns the toggle rule, and exposes `currentCategory`, `onSelect`, `onRemove`, an `icon` or `labeled` trigger variant and an alignment. The release card and the release hero render it instead of their own dropdowns.
- `DropdownMenu` carries the shared menu semantics: the trigger reports `aria-haspopup` and `aria-expanded`, content can take a role and a name, items accept `menuitemradio` with `aria-checked`, the first item takes focus when a menu opens, arrow, Home and End move between items, and Escape or a selection returns focus to the trigger.
- `tests/test_media_row.test.tsx` and `tests/test_bookmark_menu.test.tsx` cover the two seams.

## Consequences

- A badge, a row action or the Bookmark category toggle changes in one place.
- The three rows share one structure while their domain content stays in its feature.
- The shared layer owns the accessible names and the menu keyboard behaviour, not each call site.
