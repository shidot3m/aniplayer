# Aniplayer

Aniplayer is a Windows player for anime from the AniLiberty catalog, shipped in two install channels — a portable archive and a per-user installer — with offline downloads and real-time Anime4K enhancement. Playback runs in the app's own webview: a `<video>` element fed by hls.js, with the React controls over the frame.

## Language

### Catalog

**Release**:
A single anime title in the AniLiberty catalog, identified by a numeric release id (a TV series, film, OVA, and so on).
_Avoid_: anime, title, show, series

**Episode**:
A single playable installment of a Release, identified by an episode id and an Ordinal.
_Avoid_: part, chapter, season

**Ordinal**:
The on-screen number of an Episode within its Release; it may be fractional.
_Avoid_: index, episode number, number

**Franchise**:
A chronologically ordered group of Releases that belong to the same story universe.
_Avoid_: series, collection, related

**Genre**:
A catalog category used to browse and filter Releases.
_Avoid_: tag, category, label

**Schedule**:
The weekly list of Releases with Episodes airing on each weekday.
_Avoid_: calendar, timetable

**Skip timecode**:
The start and stop seconds of an Episode's opening or ending, used to skip it automatically or on request.
_Avoid_: marker, timestamp, intro time

**HLS stream**:
A segmented HTTP video rendition of an Episode.
_Avoid_: video URL, link, stream

**Stream Quality**:
One selectable HLS stream tier: 480p, 720p, or 1080p.
_Avoid_: resolution, bitrate, Quality (bare)

**Text track**:
A timed-text rendition an Episode's stream carries beside picture and sound, which a viewer can switch on, off, or by language.
_Avoid_: subtitle stream, caption file, softsubs

**Hardsub**:
Subtitles burned into the picture of an Episode: always visible, never selectable.
_Avoid_: burned-in subs, softsub

**Anime4K preset**:
One of the four named enhancement modes the WebGPU renderer ships: Mode A (HQ), Mode A+A (HQ), Mode B (HQ), or Mode B+B (HQ); Mode C and Mode C+A are retired, and the enhancement can also be switched off. The choice is a persisted Setting and applies to a live frame without restarting the session.
_Avoid_: filter, mode, shader, Mode Fast, APU

**Enhancement**:
The processing of the frame the media element presents: the WebGPU renderer paints the filtered frame into a canvas over the element, which keeps decoding and keeps the audio clock. Whether the frame is enhanced is one verdict shared by the controls and the playback surface — never a second playback path.
_Avoid_: upscaler (in new text), filter chain, shader pipeline, mpv

**Enhancement profile**:
The one enhancement mode selected at a time: off, an Anime4K preset, or an NN profile (Balanced, Quality, Ultra). The chosen profile and the profile actually applied to a frame are stored separately, because a frame in flight may still belong to the previous one. An NN profile named Quality is written with its group - NN Quality - to keep it apart from Stream Quality.
_Avoid_: upscale mode, filter mode, upscaler, quality (bare)

**NN pass**:
One WGSL compute shader of the NN upscaler - 3x3 convolution, SiLU, residual add, channel repeat, depth-to-space or clamp - shared by every NN model; a model graph is a sequence of passes over numbered tensor slots.
_Avoid_: kernel, shader stage, op

**Q0**:
The FP32 precision profile of the NN upscaler: f32 weights and activations, the baseline Q1 (FP16) and INT8 are compared against. It runs without the shader-f16 feature.
_Avoid_: baseline, default profile

**Full frame**:
Running an NN enhancement profile over the entire video frame in one dispatch set, without cutting it into tiles. Whether it fits is decided from measured per-stage p95 and peak VRAM; the WebGPU device limits and dispatch caps must also allow the frame's tensor planes.
_Avoid_: whole image, uncropped pass

**Tiling**:
Splitting a frame into overlapping regions processed one after another so that an NN profile stays inside the frame-time and VRAM budgets when full frame does not fit.
_Avoid_: cropping, chunks

### Planned catalog and playback terminology

These terms describe the target in [ADR 0044](docs/adr/0044-yummyanime-catalog-and-playback-providers.md) and [ADR 0047](docs/adr/0047-local-identity-and-rebuildable-catalog.md).

**Catalog entry**:
One item presented on a single anime card and shared across the library. Several AniLiberty **Releases** can belong to the same **Catalog entry**.
_Avoid_: provider release, video

**Aniplayer ID**:
The stable local identity of a **Catalog entry** across changes of catalog, **Dub** and **Playback provider**. Several external identifiers can refer to the same **Aniplayer ID**.
_Avoid_: YummyAnime ID, Shikimori ID, release ID

**Dub**:
A particular voice recording of an anime. Several **Playback providers** can carry the same **Dub**, and one studio can record more than one **Dub** for the same **Catalog entry**.
_Avoid_: studio, player, provider

**Playback provider**:
A service that supplies video for an **Episode** in a particular translation. Two providers can offer the same **Dub** at different qualities.
_Avoid_: player, dub, stream URL

**Dub availability**:
The set of **Episodes** offered in a chosen **Dub** for a **Catalog entry**. The same **Episode** offered by several **Playback providers** counts once.
_Avoid_: aired count, watched count, season length

**Waiting for an episode**:
The **Continue Watching** state shown when the next **Episode** has yet to air. Its expected air date may be unknown.
_Avoid_: waiting for a dub, season complete

**Waiting for a dub**:
The **Continue Watching** state shown when the next **Episode** has aired and the selected **Dub** has yet to reach it. A different **Dub** may already be available for that episode.
_Avoid_: season complete, rewatch, playback failure

### User state

**Bookmark**:
A Release saved by the user under exactly one Bookmark category.
_Avoid_: favorite, saved item, list entry

**Bookmark category**:
One of WATCHING, PLANNED, POSTPONED, ABANDONED, NOT_INTERESTED, FAVORITES, or WATCHED.
_Avoid_: status, tag, label

**History entry**:
The stored playback state of one Episode: last position, duration, completion flag, and update time.
_Avoid_: progress record, view, log

**Watch progress**:
The last playback position of an Episode and whether it is finished.
_Avoid_: position, timestamp

**Next Episode**:
The Episode to play next in a Release: the unfinished one at its saved position, else the first unwatched one after the last watched, else the first Episode when everything is watched (a rewatch). After an Episode ends, the next unwatched Episode after it.
_Avoid_: upcoming episode, following episode

**Continue Watching**:
The home-screen list of Releases with Watch progress and either no Bookmark or a WATCHING Bookmark, offering each one's Next Episode; a Release whose every Episode is watched leaves the list.
_Avoid_: resume list, recent, in progress

**Download**:
A user-requested local copy of an Episode or Release, produced by an HLS download — the only way to obtain an Episode.
_Avoid_: save, cache, transfer, torrent

**Download request**:
Everything one Download of an Episode starts from: its Release, the Episode, the Quality, the HLS stream and the Skip timecodes. The Quality is the one playback would choose for that Episode.
_Avoid_: download payload, download job

**Downloaded episode**:
A Download indexed in the local database with its file path, size, Quality, and Skip timecodes, so it can be played offline. It stores the local Offline playlist of the Episode.
_Avoid_: local file, cached episode

**Offline playlist**:
The `index.m3u8` inside a downloaded Episode folder, whose segment, init-segment, and key URIs point at the local files beside it. The webview plays it over the asset protocol, without the network.
_Avoid_: cached playlist, manifest file

**Offline Episode**:
The Episode a Downloaded episode plays as: one source, its Offline playlist, filed under the downloaded Quality. It is a projection of the stored record, not a second copy of it.
_Avoid_: fake episode, local episode

**Download status**:
One of PENDING, DOWNLOADING, COMPLETED, or FAILED. `DOWNLOADING` is owned by a live task; `FAILED` covers both a download that errored and an Interrupted download the app reconciled at startup.
_Avoid_: state, phase

**Interrupted download**:
An HLS Download whose process died before its task reached a terminal state, leaving a `DOWNLOADING` row with no Offline playlist and orphan segments on disk. The next startup reconciles it to `FAILED` and leaves its bytes in place; the library offers to download it again.
_Avoid_: stalled download, broken download, resume

**Setting**:
A persisted user preference, such as volume, preferred Quality, Anime4K preset, or hotkeys. Every Setting is declared once in the Setting schema with its key, default and validation rules.
_Avoid_: option, config

**Setting schema**:
The single declaration of every persisted Setting, with its storage key, default, parsing, validation and serialization. A stored row the schema does not name, or cannot validate, falls back to the default.
_Avoid_: settings map, config object

### Design

**Night cinema**:
The app's design direction, recorded in ADR 0018: a dark screening room where the poster and the playing frame are the only rich visual material and everything around them - chrome, surfaces, type - stays quiet. Dark only; no light theme exists. The redesign is the current interface: the stock rose palette is retired, and the prototype in `_evidence/design/night-cinema/` stays as the frozen reference.
_Avoid_: dark theme, new design, redesign style, mode

**Accent**:
The runtime accent of the interface (`--accent` and `--accent-soft` on `:root`, registered with `@property` so a change interpolates over 600 ms). It comes from the current Release's Artwork palette, cached by URL; before an answer and in a plain browser it holds the night-cinema prototype's amber (`#d9a441` / `#e8c67f`). Components read the accent through the semantic tokens (`accent`, `accent-soft`, `primary`); status hues keep their own utilities.
_Avoid_: brand color, highlight color, theme color

**Artwork palette**:
The accent pair derived from a poster (`shared/lib/artworkPalette.ts`): the image is quantized into dominant colors, and the winning color's hue is kept while its saturation is clamped to a readable range - a dominant tone and a lighter, softer companion. The WebView computes it from bytes Rust fetched, because the CDN sends no CORS headers; it is cached by artwork URL and applied to `:root`.
_Avoid_: color extraction, dominant color, auto theme

**Plate**:
A small label stating a fact about content: the format («ТВ»), the year, the episode count, the Quality of a downloaded Episode («1080p») or the Bookmark status. On a Poster it is drawn by the Poster overlay; the downloads row keeps its Quality plate. No other surface carries a tinted plate - elsewhere the night-cinema direction uses tone steps and plain text.
_Avoid_: badge, chip, tag, pill

**Timecode**:
Playback position and Episode duration read as `mm:ss` — above the player's timeline and on episode rows. The single tabular-numeral treatment across every duration and Ordinal is part of the night-cinema direction.
_Avoid_: mono labels, code font, counters

**Control island**:
One floating group of player controls serving a single function — seeking, transport, episode navigation, utilities, or the title. The player's chrome is a set of islands above the playing frame, not a single bar.
_Avoid_: control bar, toolbar, panel, cluster

**Frame scrim**:
A gradient under the visible controls that darkens the top and bottom of the playing frame. Opening settings or the episode drawer dims the frame further.
_Avoid_: blur overlay, backdrop, veil, frosted screen

**Transport**:
The player's command module (`playerTransport.ts`): play, pause, seek, Volume and Speed, and the only path from the UI, the hotkeys and the Control islands to the Playback session. It moves the session; it does not hold its position.
_Avoid_: controls, playback controller

**Player chrome state**:
What the player's chrome has open — the Episode drawer and the settings panel — owned by `playerUiStore`. Opening it re-renders only the surfaces that read it, never the Transport, and it never reaches the Playback session.
_Avoid_: overlay state, modal state

**Poster**:
The one shared media component (`src/shared/ui/poster.tsx`) that turns a Release, a bookmark snapshot, an Episode or an ImageSource into an image: it picks the image variant, joins the CDN base and draws the common placeholder. Its size vocabulary is `card`, `hero` and `row`.
_Avoid_: thumbnail, cover, image widget

**Poster overlay**:
The surface stacked on a Poster (`src/shared/ui/poster-overlay.tsx`) that adds the status plate, the content facts and the quick Bookmark action by composing the shared Poster and BookmarkMenu. It never resolves image sources itself.
_Avoid_: poster card, card overlay, cover widget

**Glass surface**:
The night-cinema material of floating chrome: a translucent dark fill, a 1px bright hairline border, edge refraction on the surface itself and one soft drop shadow, shipped as the `glass` utility. It belongs to menus, dialogs, toasts and floating player panels.
_Avoid_: frosted screen, blur overlay, acrylic

**Heart field**:
The decorative ground of the shell: one static `public/hearts.svg` masked over an accent gradient, sized to the full page and scrolling with its content. It is decoration only - hidden from assistive technology and never interactive.
_Avoid_: background hearts, wallpaper, pattern

**Sliding indicator**:
The hairline under the active tab (`src/shared/ui/sliding-indicator.tsx`) that measures the active trigger and glides to it with the Web Animations API. It animates transform only - width is `scaleX` on a 1px line - and places instantly under `prefers-reduced-motion`.
_Avoid_: active tab underline, tab marker, animated border

### Platform

**Install channel**:
One of the two forms a build ships in: the portable archive or the per-user installer. Both keep their data beside their own executable, so nothing in the app knows which channel it is running under.
_Avoid_: edition, flavor, variant, build type

**Portable bundle**:
The channel that needs no installation — `aniplayer.exe` and an empty `data/` in an archive, unpacked wherever the user can write. Moving it to another machine is copying one folder.
_Avoid_: zip build, standalone executable

**Setup installer**:
The per-user NSIS channel: it adds a Start Menu shortcut and an uninstall entry, installs into the user's own profile without elevation, and registers nothing else. Removing the app leaves `data/` and `downloads/` on disk, because they were never part of its payload.
_Avoid_: MSI, per-machine install, package

**JS toolchain**:
Bun — the single runtime, package manager, and script runner of the project's frontend tooling. It installs dependencies, runs every script and tool, and hosts the tests; no Node runtime or npm client path remains in the project.
_Avoid_: npm, npx, node, package runner

**WebView playback**:
The app's only playback path: a `<video>` element inside the main window, fed by hls.js through Media Source Extensions, drawing the frame under the React controls. Every source — online HLS, Offline playlist, downloaded file — reaches that element.
_Avoid_: native playback, mpv, external player

**Retry walk**:
The session's own bounded answer to a CDN backend that stopped answering: after its count of failed segments is spent and the element has run out of buffered media, the playhead moves one segment past the hole, one segment further each step, until the walk itself runs out and the fault is explained. Steps are never taken while watchable media is still buffered, so a dead host costs its own segment and nothing else.
_Avoid_: retry loop, infinite backoff, stall

**Playable source**:
The URL Rust hands the media element for an Episode source, and the only way a stored path reaches it: a re-parsed `http(s)` URL, or the asset URL of a canonical file inside the downloads folder.
_Avoid_: file path, source string

**IPC command**:
A named operation through which the WebView asks the Rust backend to act.
_Avoid_: API call, RPC, endpoint

**IPC adapter**:
The one shared module through which WebView code reaches Rust (`src/shared/lib/ipc.ts`): it answers whether the page runs inside Tauri and turns a call made outside it into an explicit typed error instead of a silently dropped request.
_Avoid_: invoke wrapper, Tauri helper

**Catalog gateway**:
The one module through which WebView code reaches the AniLiberty catalog (`catalogApi` in `src/features/catalog/api/`): one operation per catalog method, each parsing its own answer, over a transport seam that answers through IPC inside Tauri and through plain HTTP otherwise.
_Avoid_: API client, fetch wrapper, catalog service

**Shell**:
The application composition root (`src/app`) that shows one screen at a time - Home, Genres, one Genre, Search, Bookmarks, Downloads or Release details - and wires feature stores. Screen-selection state and the back-navigation policy live in the shared layer (`src/shared/lib/shell.ts`) because feature widgets request screen changes, and a feature never depends on the shell.
_Avoid_: router, page manager

See [docs/architecture.md](docs/architecture.md) for how these concepts map onto modules, and [docs/adr/](docs/adr/) for the decisions behind them.
