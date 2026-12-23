# 31. Night-cinema foundation: additive tokens, glass and the restyled shared kit

Date: 2026-12-22

Status: accepted. Amends ADR 0018: the accent becomes the runtime autocolor value (the prototype's amber until the artwork palette module lands) and status/fact plates return on posters. The motion values are ADR 0021's charter, encoded as tokens. Amended 2026-12-23 ([#117](https://github.com/shidot3m/aniplayer/issues/117)): the artwork palette module has landed (ADR 0032), the legacy rose palette and the slate overrides are removed, and the screens take their ink and accent from the semantic layer.

## Context

ADR 0018 set the night-cinema direction and ADR 0021 amended its motion charter, but the delivery was reverted in `e66ecfb` before release: the code of record still draws the stock rose palette and the flat shared kit. The redesign restarts at its foundation (issue #109): design tokens, the glass material, motion tokens, the heart field and the shared primitives, with no screen redesigned. The prototype in `_evidence/design/night-cinema/` refines the palette once more: the accent becomes a runtime autocolor value taken from artwork instead of a fixed crimson.

## Decision

- **Additive semantic tokens.** `src/index.css` gains the night-cinema semantic layer (`--color-surface`, `--color-foreground`, `--color-faint`, `--color-accent`, `--accent`-backed primary) beside the legacy tokens. Legacy names keep existing and point at the new layer where that is safe (`--color-primary` → `var(--accent)`); the rose palette entries stay until every screen migrates, so untouched screens keep working.
- **Runtime accent.** `--accent` and `--accent-soft` are registered with `@property` and live on `:root` with a 600 ms transition, so a palette change interpolates instead of snapping. Until the artwork palette module lands they hold the prototype's amber fallback (`#d9a441` / `#e8c67f`). Computing the palette from artwork is a separate delivery, not part of this decision.
- **One glass material.** `glass` is a Tailwind utility: translucent dark fill, a 1px hairline bright border, `backdrop-filter: blur(20px) saturate(1.15)` and one soft drop shadow. It is applied to the surface itself - menus, dialogs, toasts, islands - and never to the whole playing frame (ADR 0021).
- **Motion tokens.** ADR 0021's curves and durations become named values: `--ease-out-strong` `cubic-bezier(0.23, 1, 0.32, 1)`, `--ease-drawer` `cubic-bezier(0.32, 0.72, 0, 1)`, `--motion-hover` 140 ms, `--motion-press` 100 ms, `--motion-surface` 220 ms, `--motion-indicator` 260 ms.
- **Heart field.** One static SVG (`public/hearts.svg`) masked over an accent gradient in a fixed pseudo-element under the shell content: painted once, never repeated, never generated at runtime, and non-interactive.
- **Shared kit restyled in place.** `Button`, `Input`, `Badge`, `Dialog`, `DropdownMenu`, `Tabs`, `MediaRow`, `BookmarkMenu` change look, not API. `SlidingIndicator` measures the active trigger and animates with the Web Animations API, encoding width as `scaleX` on a 1px line so transform is the only animated property; it places instantly under `prefers-reduced-motion` or when WAAPI is unavailable. `PosterOverlay` composes the shared `Poster` and `BookmarkMenu` for the status plate, the content facts and the quick bookmark action, and resolves no image source itself. `Toast` / `ToastViewport` are the shared toast surface; features own when a toast appears.
- **Content-only screen fade.** A screen change animates only the content container (`screen-enter`); the header and the heart field stay still, so the shell never blinks.

## Considered options

- **Repoint the rose tokens at the accent immediately** - rejected: it repaints untouched screens and hides which change belongs to which migration wave.
- **Animating the indicator's width, as the prototype's CSS transition does** - rejected: width is a layout property; `translateX` + `scaleX` on a 1px line keeps the identical look on the compositor.
- **Keeping the indicator as a CSS transition** - rejected: the issue requires measurable, interruptible motion, which WAAPI provides.
- **Wiring PosterOverlay into cards now** - out of scope: screens are redesigned in the waves blocked on this foundation.

## Consequences

- The shared kit reads the new tokens while untouched screens keep their rose utilities until their wave.
- The indicator always writes its final geometry to style, so a skipped or finished animation cannot leave it misplaced.
- `GLOSSARY.md` gains Glass surface, Heart field, Sliding indicator and Poster overlay, and `docs/architecture.md` names the new shared surfaces.

## Amendment (2026-12-23, [#117](https://github.com/shidot3m/aniplayer/issues/117))

The migration is complete: no screen keeps the rose utilities, and `src/index.css` declares neither the rose nor the slate palette entries. What took their place:

- Failed and destructive text reads the crimson pair of ADR 0018: `--color-highlight` (`#e5487a`, the lightened shade measured for small text on dark) for error and destructive text, `--color-crimson` for a failed progress fill, and `bg-crimson/10` for a destructive hover tint. The filled destructive button keeps its red utility: a status hue distinct from the crimson that marks progress and current states.
- Slate utilities became the semantic ink steps: `foreground` for primary labels and the current timecode, `muted-foreground` for quiet chrome, `faint` for placeholders.
- The scrollbar track no longer hardcodes the old ground; it mixes `--color-background`.
- `tests/test_palette_policy.test.ts` fails if `rose-`, `#e11d48` or `#090a0f` reappears anywhere under `src`, and self-checks that each detector still matches its retired value.
