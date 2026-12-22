# 27. Player state is split by ownership: session, transport and chrome

Date: 2026-12-22

Status: accepted

## Context

`playerStore` held three unrelated kinds of state. It held the Playback session's state (position, duration, playing, Volume) together with the commands that moved it (`play`, `pause`, `seek`, `setVolume`, `setSpeed`), the Settings, the current Release and Episode, and the chrome's open flags (`isDrawerOpen`, `isSettingsOpen`) whose setters no surface used. The overlay subscribed to the whole store, `usePlayerControllers` took 23 props, and `PlayerBottomBar` forwarded all of them to `ControlsBar`.

The position had two writers: the session observer and the controls themselves (`seek` and `openPlayer` wrote a position the element had not reported). The next Episode had two owners too: `updateTime` advanced at `duration - 1.5` and the `ended` handler advanced again, so one Episode end could switch twice. And `setQuality` recorded the new tier before resolving its URL, so a failed resolve left the UI claiming a Quality that was never loaded.

## Decision

- `playerUiStore` owns the chrome state (`isDrawerOpen`, `isSettingsOpen`); `PlayerOverlay`, `EpisodeDrawer`, `SettingsMenu` and `ControlsBar` read the selectors they need, and opening or closing the chrome never touches the session.
- `playerTransport.ts` owns every command that moves the session (`play`, `pause`, `togglePlay`, `seek`, `seekRelative`, `setVolume`, `toggleMute`, `setSpeed`) plus the narrow selectors the UI reads. The UI, the hotkeys and the bottom bar call it; `playerStore` no longer declares those actions.
- `usePlayerControllers` takes only the overlay's own inputs (Release, Episode, back, user activity, fullscreen) and reads the rest from the selectors and the Transport. `PlayerBottomBar`, `ControlsBar` and `SettingsMenu` read the same module interfaces instead of forwarding props.
- The position and the duration in the store are written only by `updateTime`, which the session observer calls. Controls move the element; the observer reports back.
- `ended` is the only owner of the next-Episode advance, guarded so a repeated event cannot switch twice. The near-end threshold and the store's `playNextEpisode` / `playPrevEpisode` bridges are gone.
- `setQuality` resolves the tier's URL and switches the session first; only then does it record `activeQuality`. A failed resolve keeps the previous tier and shows the error.

## Consequences

- Opening the drawer or the settings menu cannot re-render the Transport or the media session.
- One Episode end produces one switch, and the UI cannot show a position or a Quality the session did not confirm.
- Any new control goes through the Transport, so play/pause/seek/volume behavior cannot fork per surface.
- The Rust side is unchanged: this is a WebView state split, not a new playback path.
