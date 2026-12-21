# 21. Player control islands and the motion charter

Date: 2026-11-13

Status: accepted as design. The grill session settled every branch; delivery waits on approval of the
standalone prototype (`E:\Coding\aniplayer-player-prototype\index.html`, outside this repository).
Supersedes the motion charter of ADR 0018 for the player and amends its glassmorphism exception.

## Context

ADR 0018 named the night-cinema direction but its delivery was reverted; the player of record is still
a top bar, a bottom bar, a gear dropdown, an episode drawer and inert toast classes, with opacity fades
as its only motion. The user asked for a redesign built on floating control islands, gave two references
(glass pills and round buttons over a full-bleed illustrated frame; a warm flat-illustration landing with
a serif display), and required a standalone multi-variant HTML prototype before any app implementation,
plus motion everywhere and a light blur when settings open. The interview settled the blur precisely:
blur lives on the glass surfaces themselves, never over the whole playing frame.

## Decision

- **Scope — the whole player overlay.** Title, seek, transport, episode navigation, utilities, settings,
  episode drawer and toasts are recomposed together. Catalog and Release page stay untouched (waves 1
  and 3 of ADR 0018).
- **Island anatomy.** Five Control islands: a full-width seek island above the bottom row; below it an
  episode island (Ordinal, name, episode-list button) left, a transport island (prev, play/pause, next)
  centre, a utilities island (mute + 72 px volume slider, settings, fullscreen) right; a title island
  (back, Release name, romaji) top-left. Islands surface and hide together.
- **Material — glass without a frosted screen.** Islands, the settings panel, the drawer and toasts carry
  a translucent dark fill, a hairline bright border and `backdrop-filter` blur on the surface itself.
  The Frame scrim is dim only (~40%): opening settings or the drawer never blurs the whole frame. A
  full-frame blur over live video repaints every frame in WebView2 and was rejected by the user.
- **Palette and type — ADR 0018 as shipped direction.** Graphite ground, crimson `#A4133C` for progress
  and current states, lightened `#E5487A` for OP/ED zones and small accent text, off-white primary button
  with dark icon, Inter with Cyrillic, tabular-numeral Timecodes at the seek island's edges.
- **Motion charter (replaces ADR 0018's).** Auto-hide of the islands is an opacity + small translate fade
  of 200 ms with strong ease-out; controls stay clickable immediately. Occasional surfaces (settings,
  drawer, toasts, episode change) enter and exit in 150–300 ms, exit symmetric to entry, strong ease-out
  `cubic-bezier(0.23, 1, 0.32, 1)`, drawer on `cubic-bezier(0.32, 0.72, 0, 1)`. Springs only on gestures
  (seek thumb drag, volume). Hover and press are CSS transitions of 100–160 ms. Frequent actions
  (hotkeys, play/pause) get press feedback only, no entrance animation. Every animation ships with
  `prefers-reduced-motion` (keep opacity, drop travel) and `hover: hover` gating; no `transition-all`,
  no animated layout properties, no `scale(0)` entrances.
- **Stack.** `motion` (motion.dev, stable) for interruptible enter/exit and gesture springs in the app;
  CSS transitions for hover, press and fades; the hand-rolled `document.startViewTransition` hook of
  ADR 0018 stays for screen transitions. `react@canary` remains rejected.
- **Settings surface.** A ~300 px glass panel-island anchored above the gear (transform-origin at the
  trigger), scale 0.95→1 + opacity in 180 ms. Rows in frequency order: speed segments, Quality segments,
  Anime4K preset select, auto-skip OP/ED switch, autoplay-next switch. Closes on Esc, outside click and
  the gear. The episode drawer and the settings panel are mutually exclusive and share the Frame scrim.
- **Toasts.** The skip prompt sits centred above the seek island; the next-episode card sits right above
  the utilities island with a countdown ring and a cancel action; both keep a 12 px gap above the islands.
- **Prototype first.** One vanilla `index.html` outside the repository, opened from `file://`, with a
  variant switcher and three styles: night glass (the shipping direction), warm heritage (the second
  reference, light and serif — prototype-only contrast; winning it would reopen dark-only as a separate
  decision), and quiet minimal (flat dark, one segmented bar, no glass). Every variant carries the full
  interaction set: play/pause, draggable seek with OP/ED zones and hover timecode, volume, settings with
  the dim scrim, episode drawer, skip and next-episode toasts, auto-hide, hotkeys. The frame is a CC-BY
  loop (Sintel, Blender Foundation) with a drawn offline fallback.

## Considered options

- **Full-frame blur under settings** — rejected: constant GPU repaint over live video in WebView2, and
  the user asked for the picture to stay sharp; blur stays on the surfaces.
- **No blur anywhere in the app** — rejected by the user's clarification: blur is wanted on every glass
  surface, just not over the whole screen.
- **One segmented bar instead of islands** — kept only as the prototype's minimal variant; the islands
  won because each cluster owns one function and the frame centre stays empty.
- **`react@canary` for `<ViewTransition>`** — rejected again, as in ADR 0018.
- **Light theme as a shipping option** — rejected; the heritage variant exists to be compared, not shipped.

## Consequences

- `GLOSSARY.md` gains **Control island** and **Frame scrim**; reviews use them as the vocabulary.
- ADR 0018's motion charter and its glass exception are amended by this ADR for the player; its palette,
  type and dark-only decisions stand.
- The player chunk gains `motion` (tree-shaken, enter/exit + springs only); the code-splitting budget of
  ADR 0002 still applies and is checked at implementation.
- The repository's quality gates (Biome, Vitest, CI) apply unchanged to the implementation.
- Implementation starts only after the user picks a prototype variant; the app keeps the current stack
  (Tailwind v4, feature boundaries, zustand) and restyles inside it.
