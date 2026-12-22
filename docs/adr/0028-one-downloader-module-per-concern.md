# 28. One downloader module per concern: queue, episode pipeline, orchestration

Date: 2026-12-22

Status: accepted

## Context

`downloader/hls.rs` carried three unrelated reasons to change: the cancel state of Release queues and running Episode tasks, one Episode's fetch/write/persist/report pipeline, and the entry points the IPC commands call. The Release walk and its cancel-flag checks lived in `commands/downloads.rs`, so queue behaviour sat in a transport adapter while the downloader only exposed begin/end primitives. Inside the pipeline, progress events were emitted and Download statuses persisted from every branch, and a Download task registered itself in shared maps before doing any work. A superseded Release queue could keep downloading out of reach of `cancel_all`, and a superseded Episode task could remove the newer task's registration.

## Decision

- `downloader/queue.rs` is the one module for cancel state. `DownloadQueue` owns the Release queues and the running Episode tasks: `begin_release`/`end_release`, superseding on a repeated start, `begin_episode`/`end_episode`, and the split between `cancel_episode` and `cancel_all`. Tickets expose only `is_cancelled`, the cancel flag, and their Episode id.
- `downloader/episode.rs` owns one Episode's HLS download: fetching the media playlist, init/key resources and segments, writing the Episode folder, persisting DOWNLOADING/COMPLETED/FAILED in one place, and emitting every progress line through one report function.
- `downloader/hls.rs` is orchestration only. `HlsDownloader` starts a Release walk, registers each Episode with the queue, hands the pipeline its cancel flag, and delegates cancellation; `commands/downloads.rs` stays a thin adapter that spawns it.
- `EpisodeDownloadSpec` is owned data, so the Release walk moves into the downloader without borrowing the command DTO.

## Consequences

- The queue invariants have one home and one seam: `test_download_queue` exercises `DownloadQueue` directly, not the commands.
- A Download no longer knows about the queue and no longer emits its own events from scattered branches; one place builds progress, one place persists status.
- Interrupted downloads, FAILED rows and the cancel paths keep their behaviour: the folder and row outcomes are the same, only their owners changed.
- Starting the same Release again can no longer race the older queue, and a superseded Episode task can no longer unregister the live one.
