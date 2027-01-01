# Architecture overview

Date: 2026-11-05

Aniplayer is a Tauri 2 desktop app: a React WebView that is also the player, a Rust backend for catalog access, local storage, downloads and the verdict on what may be played, and a portable folder that carries the executable and the user's data. This document maps the current code; when it and the code disagree, the code wins and this document is a defect. See [GLOSSARY.md](../GLOSSARY.md) for the domain vocabulary and [docs/adr/](adr/) for the decisions behind the shape.

The planned move to a YummyAnime catalog with multiple playback providers is
described in [ADR 0044](adr/0044-yummyanime-catalog-and-playback-providers.md).
The [development plan](catalog-upgrade-plan.md) maps the
[upgrade requirements](#catalog-upgrade-requirements) to ten stages and their checks.
The flows below describe the current AniLiberty integration.

## System shape

```mermaid
flowchart LR
    subgraph WebView["WebView (React 19): интерфейс и плеер"]
        Shell["App shell"]
        Features["Feature slices"]
        Stores["Zustand stores"]
        Video["<video> + hls.js (MSE)"]
        Renderer["Anime4K WebGPU canvas"]
    end

    subgraph Rust["Rust backend (Tauri 2)"]
        Commands["IPC commands"]
        ApiClient["AnilibriaClient"]
        Database[("SQLite<br/>data/aniplayer.db")]
        HlsDownloader["HLS downloader"]
        Asset["Asset protocol<br/>downloads/ only"]
    end

    AniLiberty["AniLiberty API and CDN"]
    Disk[("Portable folder<br/>data/ + downloads/")]

    Features -->|call| Commands
    Commands --> ApiClient --> AniLiberty
    Commands --> Database --> Disk
    Commands --> HlsDownloader --> Disk
    Video -->|"HLS playlist + segments"| AniLiberty
    Video -->|"Offline playlist"| Asset
    Video -->|"кадр, когда апскейл включён"| Renderer
    Asset --> Disk
    Commands -.->|"download-progress"| Stores
```

Two facts that shape the rest of this document:

- Catalog calls go through the Rust client first and fall back to direct HTTP; the catalog gateway owns that choice, never a call site.
- **The WebView is the only playback backend** ([ADR 0014](adr/0014-webview-is-the-only-playback-backend.md)). A `<video>` element fed by hls.js through Media Source Extensions plays both the online HLS stream and a downloaded Offline playlist; the Rust backend decodes no media, spawns nothing, and ships no media runtime. What stays in Rust is the decision about _which_ source may be loaded at all.

## Layers and ownership

### WebView UI

- Entry point: `index.html` → `src/main.tsx`.
- Application shell: `src/app/App.tsx` and `src/app/Header.tsx`. The shell only composes features: screen selection, store lifecycle effects, and shell chrome. Screen-selection state and the back-navigation policy live in `src/shared/lib/shell.ts`, because feature widgets request screen changes too; no feature store holds navigation state. Feature-specific markup lives inside the owning feature.
- Feature slices under `src/features/`: `catalog`, `release`, `continue-watching`, `player`, `downloads`, `bookmarks`, `settings`. Each slice owns the UI, hooks, and state it needs, and exposes a public surface through its `index.ts`; not every slice has all three.
- The catalog slice also owns the catalog gateway (`src/features/catalog/api/`): one operation per catalog method over two transports. It is the only place that decides which transport answers.
- The player feature owns the renderer as well as the interface: `src/features/player/renderer/` holds the hls.js session (`playbackSession.ts`), the retry policy it hands the library (`retryPolicy.ts`), the source adapter (`sourceUrl.ts`), the Anime4K WebGPU renderer (`anime4kRenderer.ts`), the NN upscale pass engine (`nn/`: one shared WGSL pass set, the model graph parser and the runner that executes a model over a frame - with the Anime4K renderer, the only code that reaches the GPU), the enhancement verdict (`useEnhancement.ts`) and the two hooks that connect the store and the media element (`usePlaybackEvents`, `usePlaybackSurface`). Its state is split by ownership: `playerStore` holds the session and Settings, `playerTransport` holds every command that moves the session, and `playerUiStore` holds what chrome is open. Nothing outside the feature touches them.
- Shared layer: `src/shared/types` (API and domain types), `src/shared/ui` (Radix-based primitives, the Poster media component, and the MediaRow, BookmarkMenu, PosterOverlay, SlidingIndicator and Toast shared surfaces), `src/shared/lib` (API base URLs, the IPC adapter, the ImageSource vocabulary and the CDN image join, release helpers, the Episode module, the Watch progress module, the Download request builder, and the artwork theme modules: `artworkPalette.ts` palette math, `theme.ts` accent store, `artworkTheme.ts` hook).
- The desktop frame owns the drag region and window actions. Tauri supplies resize and fullscreen state. The WebGPU renderer keeps its output until resize events settle and rebuilds only when target dimensions change.
- The catalog store persists hidden Continue Watching release IDs locally. A new playback progress write restores visibility independently of the history and bookmark records.
- The home carousel selects up to six airings from the weekly schedule and latest releases. The active slide loads Release details through the catalog cache. Tauri preserves `background_covers` for wide artwork. A landscape episode preview or a width-limited poster fills in when covers are absent.
- The glass material references the inline SVG filter in `index.html`. Its displacement map lives in `public/glass-refraction.svg`. Only the backdrop is sampled, leaving foreground text and the media renderer independent.
- `src/index.css` is the one palette and material layer: the semantic color tokens, the registered runtime accent, the `glass` utility and the motion charter. Screens take ink and accent from the semantic layer; a status hue without a semantic token yet (amber, emerald, red) stays a stock utility. `tests/test_palette_policy.test.ts` keeps the retired stock palette out of `src`.
- State is client-side and optimistic: the shell store (`src/shared/lib/shell.ts`) holds the active screen, `catalogStore` holds cached Releases, bookmarks, and history; `playerStore` holds the session's state and Settings, `playerTransport` drives the media element through the session, and `playerUiStore` holds the player chrome's open state; `downloadStore` holds downloads and subscribes to backend events; `bookmarksViewStore` holds the Bookmarks screen's selected category so it survives leaving the screen.
- The UI also runs in a plain browser (`bun run dev` without Tauri) for catalog work. In that mode the catalog gateway uses direct `fetch`, bookmarks and settings fall back to browser storage, and downloads are unavailable; the artwork accent keeps its fallback, because the CDN cannot be read without Rust.

Boundary rule, enforced by `tests/test_feature_boundaries.test.ts`:

- A feature may import its own internals, the shared layer, and other features only through `@/features/<name>` (the barrel).
- Importing another feature's internals (`@/features/<name>/ui/...`) is a test failure.
- Code outside `src/features` reaches features only through their barrels.

### IPC boundary

The WebView reaches Rust through the shared IPC adapter: `call` in `src/shared/lib/ipc.ts` wraps `invoke` from `@tauri-apps/api/core`, and `inTauri()` is the only runtime check; the catalog gateway reads it inside its transport policy. Outside Tauri `call` answers with a typed `BackendUnavailableError` instead of dropping the request; call sites that need a browser no-op branch on `inTauri()`, and a backend error is passed through unchanged. Commands are grouped by domain in `src-tauri/src/commands/` and registered in one `generate_handler!` list in `src-tauri/src/lib.rs`. No player command is `async` any more: nothing waits on a session mutex, and a command that only inspects the filesystem runs on the thread it is handed.

| Command family  | Commands                                                                                                      | Rust service                                              |
| --------------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `api_*`         | status, latest releases, schedule, genres, genre releases, release details, franchises, search, artwork bytes | `AnilibriaClient`, `ArtworkService` (`src-tauri/src/api`) |
| `db_*`          | bookmarks, history, continue watching, settings, download metadata, downloaded-episode index                  | `Database` (`src-tauri/src/db`)                           |
| `downloader_*`  | HLS episode/release download, cancel, delete, open folder                                                     | `HlsDownloader` (`src-tauri/src/downloader`)              |
| `player_*`      | resolve_source                                                                                                | `playback::resolve_source`                                |
| `app_*`, `ping` | ping, fullscreen                                                                                              | Tauri window                                              |

Backend events are one-way, Rust → WebView:

- `download-progress` — per-episode HLS progress: segment counts, bytes transferred, mean throughput, percentage, status and error. A COMPLETED line makes `downloadStore` reload the downloaded-episode index, and a CANCELLED one drops the task from the queue.

Playback state needs no event channel: it is read off the media element the page owns.

### Rust services

`startup::bootstrap` is the composition root. It resolves the application directory, opens the database, drops the Downloaded episodes an older build indexed from torrent payloads, reconciles the downloads a previous process died in the middle of (moving orphaned `DOWNLOADING` rows to `FAILED` — [ADR 0019](adr/0019-interrupted-hls-download-reconciles-to-failed.md)), creates the HLS downloader, and builds `AppState`; each fallible step fails with an actionable `StartupError` that is shown in a native dialog. Nothing half-started is left behind, and nothing is supervised after the start: there is no child process to keep glued to the main window.

`AppState` holds `Arc`s to the database, API client, artwork service, HLS downloader, and the application directory.

| Module                    | Responsibility                                                                                                                                                                             |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `api/`                    | `reqwest` client for AniLiberty endpoints, response models, URL encoding; `artwork.rs` is the allowlisted, size-capped, cached artwork byte service.                                       |
| `commands/`               | Thin IPC adapters: validation, locking, delegation, event emission. No business logic beyond argument shaping.                                                                             |
| `db/`                     | `Database` (one `Mutex<Connection>`), schema creation, repository methods, row models.                                                                                                     |
| `downloader/hls.rs`       | Orchestration of HLS downloads: starts Release queues and Episode tasks, cancels them, and backs the `downloader_*` commands.                                                              |
| `downloader/episode.rs`   | One Episode's HLS download: fetches the media playlist, segments, init and key resources, writes the folder, persists status and Skip timecodes, emits progress with bytes and throughput. |
| `downloader/queue.rs`     | Cancel state of Release queues and running Episode tasks: begin/end, supersede on restart, cancel one Episode versus cancel all.                                                           |
| `downloader/playlist.rs`  | Rewrites a fetched media playlist into an Offline playlist: local segment names, init/key resources, ENDLIST; rejects master and byte-range playlists.                                     |
| `playback.rs`             | The one gate on what may be played: `resolve_source` re-parses a stream URL or canonicalizes a downloaded file inside `downloads/`, and refuses everything else.                           |
| `startup.rs` / `state.rs` | Bootstrap, path resolution, the legacy-download purge, fatal-error reporting, and the managed application state.                                                                           |

## Data flows

### Catalog and library

1. `App` mounts and calls `catalogStore.loadInitialData()`: the latest Releases through the catalog gateway, history through `db_get_all_history` inside Tauri, then bookmarks, genres and the week Schedule.
2. Search, genre pagination, and release details call the catalog gateway (`catalogApi` in `src/features/catalog/api/`): one operation per catalog method. Inside Tauri the IPC transport asks the matching `api_*` command first and falls back to a direct `fetch` against the same AniLiberty base URL; in a plain browser HTTP is the only transport. The store never picks a transport. The catalog answers a Franchise with its Releases in storage order, so the gateway re-sorts them by `sort_order` for both transports before the Release page shows the related tabs.
3. Release details are cached in the store and in browser storage; a bookmark stores a JSON snapshot of the Release.
4. Bookmarks and watch progress are optimistic in the store and persisted through `db_save_bookmark` / `db_save_history`. Watch progress is saved at most every 4 seconds while playing and on pause/unmount; the Episode module decides completion at 90% of an Episode's duration, and the Watch progress module owns that verdict for every surface that reads watched-ness.

### Playback session

1. `playerStore.openPlayer` receives a Release and an Episode. If the Episode has no HLS URLs, it loads full Release details through the catalog gateway.
2. `App` renders `LazyPlayerOverlay` inside `Suspense`. The overlay draws `PlayerVideoViewport`, which is the frame itself: a `<video>` element for the session to bind to.
3. `resolvePlayableUrl` asks `player_resolve_source` for the Episode's stored source and gets back the URL to load: a stream URL re-parsed by the Rust URL parser, or an asset-protocol URL whose percent-encoded segments spell out the file's folder. The folder has to stay addressable, because the Offline playlist names its segments bare filenames and hls.js resolves them against that directory. Outside Tauri — the browser catalog mode — the source is already a stream URL.
4. `playback.open(url, start, settings)` records the request, and the session dynamic-imports hls.js, attaches it to the element the view provided, and loads the playlist. The order does not matter: `open()` before `attach()` keeps the request pending, `attach()` before `open()` binds what is already playing. That is what lets React remount the overlay in development without taking the picture down ([#48](https://github.com/shidot3m/aniplayer/issues/48)).
5. Resume: the start position from Watch progress is applied when the element reports `loadedmetadata`, then playback begins. The Transport module (`playerTransport.ts`) is the one path from the UI, the hotkeys and the Control islands to `setPaused`, `seek`, `setVolume` and `setSpeed` on the element. `timeupdate` returns through `usePlaybackEvents` into `playerStore.updateTime`, which drives auto-skip of opening/ending timecodes and persistence of watch progress; the position in the store is only what the observer reported, never a value a control invented. The next Episode is advanced by `ended` alone (picked by the Watch progress module, which skips watched ones), with one guard against a repeated event; the old near-end threshold is gone. Keyboard input belongs to the player, not to the control that holds focus: `usePlayerHotkeys` listens on `window`, takes the arrow keys even while the seek bar or the volume slider is focused, and calls `preventDefault` so the slider's own step cannot move the playhead as well — only a field meant for typing suppresses the hotkeys ([#36](https://github.com/shidot3m/aniplayer/issues/36)).
6. A fatal hls.js media error gets one `recoverMediaError()` attempt; after that the overlay shows a Russian explanation and the session ends. There is no codec-capability probe and no remux layer: nothing asks the machine whether it can decode before trying ([ADR 0009](adr/0009-matroska-remux-and-codec-probe.md) stays superseded).
7. A failing network is answered by the retry policy in `renderer/retryPolicy.ts`, never by the library's defaults: bounded per-request timeouts and backoff for segments and playlists, and one ladder on top of them. When the media has eaten its buffer and segments are still failing, the session walks — it moves the playhead one segment past the hole, one segment further each step, and the step that would jump ahead of watchable media is not taken at all. The walk is what AniLiberty's CDN forces: a segment's 302 backend is chosen by the segment and stays chosen, so re-asking a dead segment asks the same dead machine, while the next segment is a new host ([#62](https://github.com/shidot3m/aniplayer/issues/62)). Only a spent walk ends in a fault the overlay explains.
8. The store owns that lifetime, not the view: `openPlayer` starts the session, `closePlayer` ends it, and a fault ends it through `reportFault` while the overlay stays mounted to show the reason. Unmount still saves watch progress.
9. Quality is not an HLS level here: every AniLiberty tier is its own media playlist, so `setQuality` resolves that tier's URL and calls `switchUrl`, which reloads the source under the live element and carries the position and the paused state over. Only a resolved URL becomes the active Quality; a failed resolve keeps the previous tier and shows the error. The session is never restarted ([#50](https://github.com/shidot3m/aniplayer/issues/50)), and a switch during a retry drops the walk step that was queued instead of stacking onto a source that already moved.
10. There is no subtitle path in the session, and nothing is being withheld: the catalog delivers no text track to read. Every playlist the CDN hands the player is a Media Playlist, whose tag set may not declare a `#EXT-X-MEDIA` rendition at all (RFC 8216 §4.3.4), and no scanned segment carries a caption elementary stream or a CEA-608 SEI message — the two things hls.js would need before it produced a `TextTrack` ([ADR 0017](adr/0017-no-subtitle-control-the-catalog-delivers-no-text-track.md), measured in [#64](https://github.com/shidot3m/aniplayer/issues/64)). `PlayerVideoViewport` renders no caption track and carries no suppression comment: the caption lint is exempted for that one file in `biome.jsonc`, so the decision lives where a reviewer reads lint policy rather than in a JSX comment.

### Offline playback

1. `DownloadsView` reads the downloaded-episode index through `db_get_all_downloaded_episodes`. Each COMPLETED row is projected by the Episode module's `offlineOf` into an Episode with one source, its Offline playlist, filed under the downloaded Quality.
2. The stored `file_path` — an Offline playlist `index.m3u8`, or the single file a pre-playlist layout left behind — goes to `player_resolve_source` unchanged. It canonicalizes the path, refuses anything that is not a file inside the app's `downloads/` folder, and answers with the asset-protocol URL of that file. hls.js resolves segment, `#EXT-X-MAP` init and `#EXT-X-KEY` URIs against the same folder, so a downloaded Episode plays with the network off.
3. Seeking, Quality, Skip timecodes and Watch progress are the same calls as online playback.

### Anime4K

The enhancement is a WebGPU renderer drawn over the media element ([ADR 0015](adr/0015-anime4k-as-a-webgpu-renderer.md)); the mpv GLSL chain left the tree with the subprocess backend.

1. Settings holds the two Preferences — `anime4k_enabled` and `anime4k_preset` — through `db_save_setting`, and the player menu holds the switch. Both apply to a live Episode: the choice is read by the surface, not by the session.
2. `useEnhancement` is the one verdict shared by the menu, the Settings tab and the playback surface: whether the frame is filtered, and what stops it from being. Without `navigator.gpu` the control is disabled with the reason shown in its place and the element stays untouched; a preference saved on another machine cannot make the UI promise a filtered frame.
3. When the verdict is "on", `PlayerVideoViewport` mounts `Anime4kCanvas` over the element and puts the element at `opacity-0` — still decoding, still driving the audio clock — and the canvas dynamic-imports `renderer/anime4kRenderer`, so the shader tables are fetched only for a user who switched the enhancement on.
4. The renderer asks for an adapter, copies each frame the element presents (`requestVideoFrameCallback`, with `seeked` forcing a redraw) into an input texture, runs the preset's pipeline from `anime4k-webgpu`, and blits the pipeline's output to the canvas. A tick that arrives while the element has no current frame data (`readyState < HAVE_CURRENT_DATA`) is skipped instead of copied: the element can outrun the loop at a source swap, a buffer eviction or a seek, and the copy throws there. If the adapter or the canvas context is refused, the renderer reports the reason into `enhancementFault`, the verdict goes to "not active", the canvas unmounts and the element is visible again: never a black plate over a live picture. The control stays usable — switching off and on drops the recorded reason and asks the GPU again, because a refused adapter once is not a missing feature.
5. Four presets, one per pipeline the upscale ships (Mode A, A+A, B, B+B; Mode C and C+A are retired by [ADR 0035](adr/0035-four-anime4k-presets.md)). A stored name that is not one of them resolves to the default, so no Setting can address a filter that does not exist.
6. Switching the enhancement off or changing the preset stops the renderer and rebuilds it on the same canvas; the session, the position and the audio are never interrupted.

### HLS download

1. A release or episode action sends one `DownloadEpisodeItem` per episode to `downloader_start_episode` or `downloader_start_release`.
2. The command spawns a Tokio task; `HlsDownloader` registers the Episode in the queue and `EpisodeDownload` records a DOWNLOADING row with the Skip timecodes, then fetches the playlist.
3. `prepare_local_playlist` resolves the segment URIs against the playlist URL and rewrites the URI lines to `segment-NNNNN.ts`, preserving `#EXTINF` and the other tags and closing the playlist with `#EXT-X-ENDLIST`. `#EXT-X-MAP` init segments and `#EXT-X-KEY` keys are downloaded beside the playlist and rewritten to local names, because the player replays the folder from disk; only master (`#EXT-X-STREAM-INF`) and byte-range (`#EXT-X-BYTERANGE`) playlists are rejected.
4. Segments are written to `downloads/<release_id>/<ordinal>/`, then the playlist is written as `index.m3u8`. The row is updated to COMPLETED with the size of segments plus playlist. Failures remove the folder and become FAILED; cancellation deletes the folder and the row. A download whose process dies before the task reaches any of these outcomes is left `DOWNLOADING` with no playlist and orphan segments on disk; the next startup moves it to `FAILED` without touching those bytes, and the library offers a re-download ([ADR 0019](adr/0019-interrupted-hls-download-reconciles-to-failed.md)). A whole-release action is one queue that walks its Episodes serially and checks its own cancel flag between them, so `downloader_cancel_all` stops the queue and not only the Episode running at that moment, while cancelling a single Episode leaves the rest queued. Starting the same Release again supersedes the older queue rather than racing it. `test_download_queue` holds that contract.
5. Progress is emitted as `download-progress` per segment — bytes written so far, mean throughput, percentage from the segment count — and consumed by `downloadStore` and the floating widget; completion triggers a reload of the downloaded-episode index. A download that never reaches the backend — no stream found, or the start call rejected — is reported as a failure line in that same widget through `downloadStore.notifyFailure`, never a native `alert` dialog ([#77](https://github.com/shidot3m/aniplayer/issues/77), held by `test_no_native_dialogs`). This is the only way an Episode reaches the device ([ADR 0013](adr/0013-hls-only-delivery-drops-bittorrent.md)).

### Settings

Every persisted Setting is declared once in `src/features/player/state/settings/settingsSchema.ts`: its storage key, default, parse, validation and serialization. `playerStore.initSettings` loads them all with one read through `loadSettings()`; `saveSetting(key, value)` validates and writes one value back. The adapter behind that seam is chosen by runtime: `db_get_settings` / `db_save_setting` over SQLite inside Tauri, and `aniplayer_`-namespaced browser storage in the plain-browser mode. Volume, preferred Quality, Anime4K preset, Anime4K enabled, and hotkeys all take that path. A stored row the schema does not know, or one it cannot validate, falls back to the default instead of failing the start. Auto-skip and autoplay toggles currently live only in the session state.

## Runtime asset layout

Same tree, either install channel ([ADR 0016](adr/0016-portable-archive-and-per-user-nsis-installer.md)) — the portable archive wherever the user unpacked it, the installed copy in `%LOCALAPPDATA%\Aniplayer`, which the installer creates without elevation:

```text
Aniplayer/
├─ aniplayer.exe
├─ data/
│  └─ aniplayer.db
└─ downloads/
   ├─ <release_id>/
   │  └─ <ordinal>/
   │     ├─ index.m3u8                    # local HLS playlist
   │     ├─ segment-NNNNN.ts              # HLS segments
   │     ├─ init-NNNNN.mp4                # #EXT-X-MAP init segments
   │     └─ key-NNNNN.key                 # #EXT-X-KEY keys
   └─ torrents/                           # what an older build left; nothing here is listed or played
```

All paths are relative to the executable's directory (`startup::app_dir`), which is why the two channels need no branching: the installer writes its files into a folder the user owns, so the installed copy finds `data/` and `downloads/` exactly where the portable one does, and nothing in the app is told which channel it is in. The archive carries no media runtime and no shader directory: hls.js is frontend code inside the bundle, WebView2 is the decoder, and the Anime4K WGSL tables are frontend code too — a chunk of the bundle that the guard test keeps off the startup path.

### Delivery stages

`.github/workflows/release.yml` runs the stages in this order, and each one fails the run rather than publishing a partial set:

1. **Refuse a mismatched tag.** On a `v*` push the tag must equal `v` plus the version in `tauri.conf.json`; `src-tauri/tests/test_distribution_config.rs` already holds `package.json`, `Cargo.toml`, and `tauri.conf.json` to one version.
2. **Build both channels once.** `bunx tauri build` emits the executable and, from the same compilation, the NSIS installer under `target/release/bundle/nsis/`.
3. **Stage the portable folder and the updater binary.** `scripts/package_portable.py` rebuilds `dist_portable/` from scratch as `aniplayer.exe` plus an empty `data/`, and the workflow packs it into `Aniplayer-portable.zip`. The bare executable is also published as `Aniplayer-portable.exe` and signed with `tauri signer sign --app-version` into `Aniplayer-portable.exe.sig`.
4. **Name and digest.** The installer is taken by the exact filename the bundler writes for the configured version (`Aniplayer_<version>_x64-setup.exe`) and published as `Aniplayer-setup.exe`; `SHA256SUMS.txt` records the SHA-256 of all four binaries in the `sha256sum` text format.
5. **Verify the set.** `scripts/verify_release.py` requires all five files, `aniplayer.exe` and `data/` inside the archive, no `mpv/` or `shaders/`, no `downloads/`, a PE executable and an NSIS installer above their size floors, a minisign signature bound to the configured version, and a sums file that names exactly those four artifacts with digests that match.
6. **Publish.** Only a `v*` tag publishes ([ADR 0043](adr/0043-versioned-releases-and-silent-self-update.md)); there is no rolling `latest` release, no `workflow_dispatch` publish, and no scheduled build ([ADR 0020](adr/0020-releases-publish-on-demand-only.md)). `gh release create --verify-tag` publishes an immutable versioned release with all five files, and GitHub marks the highest versioned release as latest.
7. **Read the set back.** The published assets are downloaded again and `sha256sum -c` is run on them, so the pipeline checks the bytes a user gets rather than only the files it still holds.

The dev flow sits outside these stages: `bun run tauri dev` needs no fetching step, and its data lives in the dev executable's own directory (`src-tauri/target/debug/`) for exactly the reason the two channels do.

## Persistence

`data/aniplayer.db` is the local-first store (see [ADR 0004](adr/0004-sqlite-local-first-store.md)):

- `bookmarks` — Release id, category, JSON snapshot, timestamps.
- `history` — (Release, Episode) playback position, duration, completion flag, timestamp.
- `downloaded_episodes` — file path, size, Quality, Skip timecodes, Download status.
- `app_settings` — string key/value pairs.

There is no migration framework: the initializer creates missing tables only. Changing an existing table requires an explicit migration and a test.

Two data cleanups run outside the schema, in `startup::purge_legacy_torrent_downloads` and `startup::reconcile_interrupted_downloads`. The Downloaded episodes an older build indexed from torrent payloads carry the `torrent-` id prefix, and they leave `downloaded_episodes` on every launch: one `DELETE` over a table the size of the user's library, no version marker, and never a file — the media an old build downloaded stays on disk and simply stops being listed. A `DOWNLOADING` row is one a task owns, so at startup — when no task is alive — every such row is a download the previous process died in the middle of; one status-only `UPDATE` moves them to `FAILED` ([ADR 0019](adr/0019-interrupted-hls-download-reconciles-to-failed.md)). Both passes touch the index and no bytes.

## Security boundaries

- The production CSP is restrictive and is contract-tested, together with the development policy and the window configuration, in `src-tauri/tests/test_security_config.rs`. The WebView now hosts the media stack, so the policy names exactly what it needs and nothing more: `media-src blob:` (the MediaSource object URL), `worker-src 'self' blob:` (the transmuxer worker, which hls.js loads from its own emitted asset because the ESM build cannot locate a worker on its own), and a `connect-src` carrying the IPC origins, the asset-protocol origins, and `https:` for the CDN. The development CSP relaxes only the Vite dev server (`script-src` inline, local HMR socket).
- The asset protocol is enabled, and `run_with_state` grants its scope at startup to `app_dir/downloads` recursively — the same root `resolve_source` canonicalizes against, so the two gates agree and no path is spelled twice. The configuration declares no scope pattern: `tauri.conf.json` has no variable for the executable's own folder, and a pattern the runtime cannot resolve is dropped silently, which would leave the page with 403 for every downloaded file.
- `player_resolve_source` validates its source in Rust and answers with a URL: `http(s)` is re-parsed and re-serialized, a local path must canonicalize inside the app's `downloads/` folder and be a file. The frontend never names a path it is not allowed to read, and nothing from the page is interpolated into an argument.
- `api_artwork_bytes` is an allowlist, not a proxy: it accepts only https URLs on the AniLiberty CDN origin and path, re-checks redirects against the same base, times out after 10 s, caps one image at 4 MiB while streaming, and keeps a byte-bounded URL cache ([ADR 0032](adr/0032-artwork-bytes-through-rust-for-the-runtime-accent.md)).
- The capability file grants `core:default` and `core:window:default` and nothing else: the page opens no URL and no path in the operating system. Revealing a downloads folder is a Rust-side call (`downloader_open_folder`), so it needs no webview permission. The guard test fails if an `opener:` or `shell:` permission, or a `magnet` scope, reappears.
- The app binds no listening socket and joins no peer network. Outbound HTTP to the AniLiberty API and CDN is the whole surface ([ADR 0013](adr/0013-hls-only-delivery-drops-bittorrent.md)).

## Current state and tracked gaps

- **Quality switching reloads the tier's playlist.** `setQuality` keeps the session, the position and the paused state, but the switch is not gapless: the new source is fetched and transmuxed from the seek point.

## Catalog upgrade requirements

The wider catalog in [ADR 0044](adr/0044-yummyanime-catalog-and-playback-providers.md)
adds search filters and a choice of dubs. Existing AniLiberty titles
must remain reachable even when YummyAnime has no matching entry. Keep the
current screens, navigation and one-click playback. Existing users should
never need to sign in, find a saved title again or download an episode again
to restore their library.

### Search filters

Extend the existing Search screen from [ADR 0033](adr/0033-genres-and-search-as-shell-screens.md).
Keep the header query and the separate Genres screen. The Shikimori reference
defines the filter choices, while the controls follow Aniplayer's Night cinema
design. Opening Search with an empty query shows the full catalog by rating,
highest first. Include announcements and entries without playable video by
default. «Доступно для просмотра» narrows the results to playable entries.
Keep the filter panel on the right, remember whether the viewer collapsed
it and collapse it automatically in narrow windows. Include quick selections
for nearby seasons, years and decades. Load more results automatically on
scroll and virtualize the result grid. On return from details, restore the
query, filters, loaded results and exact scroll position. Across restarts,
persist only the panel's collapsed preference from this search session.

| Filter             | YummyAnime support                                                                            |
| ------------------ | --------------------------------------------------------------------------------------------- |
| Sort, status, type | `sort`, `sort_forward`, `status`, `types`                                                     |
| Genres             | `genres` and `exclude_genres`                                                                 |
| Season and year    | `season`, `from_year`, `to_year`                                                              |
| Age rating         | `min_age`. Check the returned rating labels against the numeric values.                       |
| Themes             | Use the local index to separate topics such as school and time travel from genres.            |
| Episode duration   | The title's `duration` can cover a whole season. `ep_from` and `ep_to` filter episode counts. |
| Original source    | Title details include `source`. The search endpoint has no corresponding filter.              |

The [YummyAnime specification](https://api.yani.tv/swagger.json) leaves the last
three without dedicated search parameters. Filtering one loaded page cannot
establish that the catalog has no matches. Use the background SQLite index
in [ADR 0046](adr/0046-migration-backups-and-catalog-index.md) across pages.
A listed iframe alone cannot establish that an entry is playable.

### Home and catalog cache

Under [ADR 0047](adr/0047-local-identity-and-rebuildable-catalog.md), Rust
handles provider requests, media resolution and persistence. TypeScript
selects the recording and provider. The library stores local Aniplayer IDs
and confirmed external associations in `data/aniplayer.db`. The disposable
index and responses live in `data/catalog.db`. Cache posters on disk with an
initial budget of 500 MB and preserve bookmarked posters for offline use.

YummyAnime supplies Home while the existing sections and navigation stay in
place. Store catalog responses in SQLite. Show stale results immediately and
refresh them in the background. If YummyAnime is unavailable, keep the last
successful data and use AniLiberty for live browsing, search and playback.
Keep provider identities distinct when combining results and preserve local
history when YummyAnime recovers.

| Cached data                | Refresh after |
| -------------------------- | ------------- |
| Genres and reference lists | 7 days        |
| Completed title details    | 7 days        |
| Ongoing title details      | 6 hours       |
| Search results             | 30 minutes    |
| Home                       | 15 minutes    |
| Schedule                   | 1 hour        |
| Dubs of an ongoing title   | 10 minutes    |
| Dubs of a completed title  | 24 hours      |

Resolve direct playback URLs just before playback. Keep them out of the
persistent catalog cache. Expiration controls freshness and must never
remove a bookmark snapshot, history entry or downloaded copy.

### Playback and library

[ADR 0045](adr/0045-dubs-and-episode-history.md) separates the chosen dub,
its available providers and the viewer's progress. Group videos with confirmed
burned-in subtitles under «Субтитры» after the dubs. These are video choices.
The [text track policy](adr/0017-no-subtitle-control-the-catalog-delivers-no-text-track.md)
stays in force.

- Group identical recordings across providers by default. Keep distinct
  recordings by one studio separate. A Setting exposes every provider variant
  without duplicating catalog entries or history.
- After matching the preferred quality, use the viewer's provider order.
  The editable default is AniLiberty → CVH → Aksor → Kodik → Alloha.
- With Anime4K enabled, first look for a compatible provider of the same dub.
  If none works, explain the fallback and play without enhancement for this
  session. Preserve the saved preference for the next compatible video.
- Show the season total in the title details. Show each dub's available count
  in the selector. For a season of 12 with the first 10 available in AniLibria,
  the tab reads «Эпизоды (10)» and ends at episode 10.
- If episodes 5 and 7 are available but episode 6 is missing, show an
  unavailable row for 6, exclude it from the playable count and stop
  auto-advance after 5. Offer another dub of 6 if available. Only a confirmed
  gap warrants this row. Do not infer missing installments from fractional
  Ordinals or invent rows for the rest of the season.
- Keep playable Continue Watching cards ahead of waiting cards. If the next
  episode has yet to air, show «Ожидание серии» with its air date when known.
  Flag newly available episodes inside the running app only. No Windows
  notifications or checks after exit.
- After the viewer finishes episode 10, if episode 11 has aired but is missing
  in AniLibria, keep the eligible card in Continue Watching as «Ожидание озвучки».
  Offer another dub only if it carries episode 11. Let the viewer choose
  «Только эта серия» or «Для всего аниме» when accepting an alternative.
  The first keeps the title preference. A regular change in the player
  updates it. If episode 11 is still unwatched when it arrives in AniLibria,
  offer it on the same card. Watching it in another dub counts once.
  Keep the existing rules for manually hidden cards and bookmark categories.
- The [Watch progress module](adr/0026-one-watch-progress-module.md) must
  distinguish waiting from rewatching before passing a target to the carousel
  or player. A partial list for one dub cannot prove season completion.
- In Downloads, group copies within a title by dub, then list each dub's
  episodes. Playback progress stays shared across copies of the same episode.

### Upgrade checks

Follow [ADR 0046](adr/0046-migration-backups-and-catalog-index.md) before
changing the library schema. Keep the last three successful migration backups.

Verify the upgrade against a copy of a populated pre-upgrade installation
for both distribution channels. Include the SQLite database, download tree
and WebView storage. Compare the following behavior before and after the
upgrade, then restart a second time to check for duplicate entries.

| Scenario                       | Required outcome                                                                                                                                                                                                                                        |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Browse and play                | Search, genres, schedule, related seasons, carousel actions and back navigation still work. An existing title starts with the same dub as before unless the viewer changes it.                                                                          |
| Open the library               | All seven bookmark categories, saved snapshots, manual watched flags and history without bookmarks survive. A different dub of the same episode creates no duplicate card.                                                                              |
| Resume and advance             | Continue Watching restores the same episode and position, completion and next-episode selection. A hidden item stays hidden until progress is saved again.                                                                                              |
| Use the player                 | Preserve controls, hotkeys, speed, volume, quality switching with pause and position intact, Anime4K, skip timecodes, auto-advance and recovery from playback errors. Preserve saved settings.                                                          |
| Download and play offline      | Keep single-episode and whole-release downloads, progress and cancellation. Start offline and play an existing download from the same file with its quality and skip timecodes.                                                                         |
| Lose catalog access            | Launch with YummyAnime unavailable. Saved data and downloads remain accessible, and working AniLiberty playback remains independent of YummyAnime.                                                                                                      |
| Resolve conflicting identities | Include two AniLiberty editions of one title, identical numeric IDs from different catalogs, missing or conflicting matches and fractional Ordinals. Preserve the original records and files without attaching progress to the wrong edition or season. |

Today `release_id` refers to AniLiberty in SQLite, bookmark snapshots, the
WebView release cache and `aniplayer_hidden_continue`. History also uses
`episode_id`, which independently keys downloaded files. Reinterpreting old
IDs as YummyAnime IDs would silently associate unrelated titles. Any schema
change must preserve these associations through an explicit, repeatable
migration that works without network access.

## Verification gates

- Frontend: `bun run typecheck`, `bun run lint` (Biome), `bun run test` (Vitest), `bun run build`.
- JS toolchain: Bun only ([ADR 0011](adr/0011-bun-as-the-js-toolchain.md)) — a CI guard step fails when an npm/npx reference appears in `.github/workflows/` or `scripts/`.
- Rust: `cargo fmt --check`, `cargo clippy --all-targets --locked -- -D warnings`, `cargo audit`, and the hermetic test suites listed in `.github/workflows/ci.yml` — including `test_playback_source`, which holds the source verdict (a URL re-parsed, a path confined to the downloads folder, every other scheme refused), `test_download_queue`, which holds the cancel-one-versus-cancel-all contract of the release queue, and `test_startup`, which also proves the legacy purge drops torrent rows idempotently and leaves HLS rows and disk files alone, and that the interrupted-download pass moves a `DOWNLOADING` row to `FAILED` idempotently without touching its bytes.
- Frontend playback: the player feature is rendered through React Testing Library with hls.js stubbed as a module boundary (`tests/setup.ts`), covering online, offline, Quality, resume and both error paths; `tests/test_player_hotkey_slider_focus.test.tsx` holds who owns the arrow keys while a slider has focus, `tests/test_caption_policy.test.ts` holds the caption decision of [ADR 0017](adr/0017-no-subtitle-control-the-catalog-delivers-no-text-track.md) — no suppression comment anywhere in `src/`, Biome's recommended preset still in force, and the exemption pinned to the one file that renders the media element, so a second one fails the test instead of widening it — and `tests/test_bundle_split.test.ts` keeps the loader out of the entry chunk.
- Frontend enhancement: the WebGPU renderer is the other stubbed boundary (`tests/helpers/enhancementStubs.ts`), so `tests/test_anime4k_enhancement.test.tsx` covers switching on and off over a live Episode, a preset change that rebuilds the renderer, the disabled control without `navigator.gpu`, and the fallback when the renderer itself refuses — with no assertion about shader internals. `tests/test_anime4k_presets.test.ts` checks the preset list against the pipelines the package really exports, `tests/test_anime4k_renderer_frame_gate.test.ts` drives the real renderer against a fake GPU device and holds the frame gate (no copy while the element has no current frame data, one copy once it does), and the bundle guard holds the renderer chunk in its own tier and out of the eager graph.
- Packaging: `scripts/package_portable.py` stages only the executable and an empty `data/`; `scripts/verify_release.py` then requires the published set of five files — portable archive, standalone executable, its minisign signature bound to the configured version, per-user installer, checksums — and fails on an archive carrying `mpv/` or `shaders/`, an artifact under its size floor, or a sums file that names anything else. The shipped configuration behind both channels (install mode, bundler target, no `plugins.updater`, no file association, no WebView2 floor, one version across the manifests) is held by `src-tauri/tests/test_distribution_config.rs`, which CI runs with the other hermetic suites.
- Feature boundaries, bundle budgets, CSP parity, the playback-source confinement, the asset-protocol scope, the single-window stack and the closed capability surface are enforced by tests, not by convention alone.

On Windows, `src-tauri/src/updates.rs` checks the newest versioned release at startup and, when it is newer and its minisign signature verifies against the embedded public key, replaces `aniplayer.exe` before the window appears via a hidden staged helper. Both portable and NSIS-installed copies use this one path and leave `data/` and `downloads/` in place. See [ADR 0043](adr/0043-versioned-releases-and-silent-self-update.md). Continue Watching filters history by bookmark category before fetching release details, retaining WATCHING and unbookmarked progress.
