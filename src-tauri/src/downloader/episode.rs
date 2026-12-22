//! One Episode's HLS download: fetch, write, persist and report.
//!
//! `EpisodeDownload` owns the folder of one Episode. Segments and the init/key
//! resources are written beside the local playlist, which is written last
//! because its presence marks the folder complete. A failure removes the folder
//! and persists FAILED; cancellation removes it and deletes the row. Every
//! progress line is reported through one place, so all statuses carry the same
//! fields.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Instant;

use reqwest::Client;
use serde::{Deserialize, Serialize};
use tauri::Emitter;
use tokio::fs;

use crate::db::models::DownloadedEpisodeMeta;
use crate::db::Database;

use super::playlist::{prepare_local_playlist, segment_file_name};

/// The playlist file written into every downloaded episode folder.
pub const PLAYLIST_FILE_NAME: &str = "index.m3u8";

const CANCELLED: &str = "Download cancelled by user";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadProgressEvent {
    pub episode_id: String,
    pub release_id: i64,
    pub episode_ordinal: f64,
    pub total_segments: usize,
    pub downloaded_segments: usize,
    /// Bytes written to disk so far. The source announces no episode size up
    /// front, so this is a running total rather than a fraction of a known one.
    pub downloaded_bytes: i64,
    /// Mean throughput over the elapsed download, in bytes per second.
    pub speed: u64,
    pub percent: f64,
    pub status: String, // "DOWNLOADING", "COMPLETED", "FAILED", "CANCELLED"
    pub error: Option<String>,
}

impl DownloadProgressEvent {
    fn event(
        episode_id: String,
        release_id: i64,
        episode_ordinal: f64,
        transfer: Transfer,
        status: &str,
        error: Option<String>,
    ) -> Self {
        Self {
            episode_id,
            release_id,
            episode_ordinal,
            total_segments: transfer.total_segments,
            downloaded_segments: transfer.downloaded_segments,
            downloaded_bytes: transfer.downloaded_bytes,
            speed: transfer.speed,
            percent: transfer.percent,
            status: status.to_string(),
            error,
        }
    }

    fn from_spec(
        spec: &EpisodeDownloadSpec,
        transfer: Transfer,
        status: &str,
        error: Option<String>,
    ) -> Self {
        Self::event(
            spec.episode_id.clone(),
            spec.release_id,
            spec.ordinal,
            transfer,
            status,
            error,
        )
    }

    /// A terminal line: the task is over, so there are no segment counts or
    /// bytes left to state.
    fn terminal(spec: &EpisodeDownloadSpec, status: &str, error: &str) -> Self {
        Self::from_spec(spec, Transfer::default(), status, Some(error.to_string()))
    }

    /// The line a queue-level cancel reports for a task that is already gone.
    fn cancelled(episode_id: &str, release_id: i64, episode_ordinal: f64, error: &str) -> Self {
        Self::event(
            episode_id.to_string(),
            release_id,
            episode_ordinal,
            Transfer::default(),
            "CANCELLED",
            Some(error.to_string()),
        )
    }
}

/// The transfer numbers one progress line states.
#[derive(Default, Clone, Copy)]
struct Transfer {
    total_segments: usize,
    downloaded_segments: usize,
    downloaded_bytes: i64,
    speed: u64,
    percent: f64,
}

fn emit_progress(app: Option<&tauri::AppHandle>, event: DownloadProgressEvent) {
    if let Some(app) = app {
        let _ = app.emit("download-progress", event);
    }
}

/// The stored-state and progress outcome of a cancel, whether the request comes
/// from a command or the running pipeline notices its flag.
pub(super) fn report_cancelled(
    app: Option<&tauri::AppHandle>,
    db: &Database,
    episode_id: &str,
    release_id: i64,
    episode_ordinal: f64,
    error: &str,
) {
    let _ = db.delete_downloaded_episode(episode_id);
    emit_progress(
        app,
        DownloadProgressEvent::cancelled(episode_id, release_id, episode_ordinal, error),
    );
}

/// Everything one Download of an Episode starts from.
#[derive(Debug, Clone)]
pub struct EpisodeDownloadSpec {
    pub episode_id: String,
    pub release_id: i64,
    pub ordinal: f64,
    pub m3u8_url: String,
    pub quality: String,
    pub op_start: Option<f64>,
    pub op_stop: Option<f64>,
    pub ed_start: Option<f64>,
    pub ed_stop: Option<f64>,
}

/// How the pipeline stopped short of a completed Episode.
enum Abort {
    Cancelled,
    Failed(String),
}

pub struct EpisodeDownload<'a> {
    client: &'a Client,
    db: &'a Database,
    spec: &'a EpisodeDownloadSpec,
    cancel: Arc<AtomicBool>,
    app: Option<&'a tauri::AppHandle>,
    release_dir: PathBuf,
    episode_dir: PathBuf,
    playlist_path: PathBuf,
    downloaded_bytes: i64,
    started: Instant,
}

impl<'a> EpisodeDownload<'a> {
    pub fn new(
        client: &'a Client,
        db: &'a Database,
        base_dir: &Path,
        spec: &'a EpisodeDownloadSpec,
        cancel: Arc<AtomicBool>,
        app: Option<&'a tauri::AppHandle>,
    ) -> Self {
        let release_dir = base_dir.join("downloads").join(spec.release_id.to_string());
        // Every episode owns a folder with its playlist and the resources the
        // playlist names, so the player can replay it offline with no network access.
        let episode_dir = release_dir.join(spec.ordinal.to_string());
        let playlist_path = episode_dir.join(PLAYLIST_FILE_NAME);
        Self {
            client,
            db,
            spec,
            cancel,
            app,
            release_dir,
            episode_dir,
            playlist_path,
            downloaded_bytes: 0,
            started: Instant::now(),
        }
    }

    pub async fn run(mut self) -> Result<PathBuf, String> {
        // The old pipeline returned this error before any Episode state
        // existed, so there is nothing to clean up or report yet.
        fs::create_dir_all(&self.release_dir)
            .await
            .map_err(|e| e.to_string())?;

        match self.download().await {
            Ok(()) => Ok(self.playlist_path.clone()),
            Err(Abort::Cancelled) => {
                self.cleanup_cancelled().await;
                Err(CANCELLED.to_string())
            }
            Err(Abort::Failed(message)) => Err(self.record_failure(message).await),
        }
    }

    async fn download(&mut self) -> Result<(), Abort> {
        let legacy_file = self.release_dir.join(format!("{}.mp4", self.spec.ordinal));
        if fs::try_exists(&legacy_file).await.unwrap_or(false) {
            let _ = fs::remove_file(&legacy_file).await;
        }
        let _ = fs::remove_dir_all(&self.episode_dir).await;
        fs::create_dir_all(&self.episode_dir)
            .await
            .map_err(|e| Abort::Failed(format!("Failed to create episode folder: {e}")))?;

        self.persist("DOWNLOADING", 0);
        self.report(0, 0, 0.0, "DOWNLOADING", None);

        if self.is_cancelled() {
            return Err(Abort::Cancelled);
        }

        // 1. Fetch and rewrite the media playlist.
        let playlist_text = self
            .client
            .get(self.spec.m3u8_url.as_str())
            .send()
            .await
            .map_err(|e| Abort::Failed(format!("Failed to fetch m3u8 playlist: {e}")))?
            .text()
            .await
            .map_err(|e| Abort::Failed(format!("Failed to read m3u8 body: {e}")))?;

        if self.is_cancelled() {
            return Err(Abort::Cancelled);
        }

        let playlist =
            prepare_local_playlist(&playlist_text, &self.spec.m3u8_url).map_err(Abort::Failed)?;

        // 2. Download initialization/key resources and media segments.
        let total_segments = playlist.segment_urls.len();
        self.started = Instant::now();

        for resource in &playlist.resources {
            if self.is_cancelled() {
                return Err(Abort::Cancelled);
            }
            let response =
                self.client.get(&resource.url).send().await.map_err(|e| {
                    Abort::Failed(format!("HLS resource network request error: {e}"))
                })?;
            let bytes = response
                .bytes()
                .await
                .map_err(|e| Abort::Failed(format!("HLS resource bytes read error: {e}")))?;
            self.downloaded_bytes += bytes.len() as i64;
            fs::write(self.episode_dir.join(&resource.file_name), &bytes)
                .await
                .map_err(|e| Abort::Failed(format!("HLS resource file write error: {e}")))?;
        }

        for (index, segment_url) in playlist.segment_urls.iter().enumerate() {
            if self.is_cancelled() {
                return Err(Abort::Cancelled);
            }

            let response = self.client.get(segment_url).send().await.map_err(|e| {
                Abort::Failed(format!("Segment {index} network request error: {e}"))
            })?;
            let bytes = response
                .bytes()
                .await
                .map_err(|e| Abort::Failed(format!("Segment {index} bytes read error: {e}")))?;

            if self.is_cancelled() {
                return Err(Abort::Cancelled);
            }

            self.downloaded_bytes += bytes.len() as i64;
            let segment_path = self.episode_dir.join(segment_file_name(index));
            fs::write(&segment_path, &bytes)
                .await
                .map_err(|e| Abort::Failed(format!("File write error: {e}")))?;

            let downloaded = index + 1;
            let percent = ((downloaded as f64 / total_segments as f64) * 1000.0).round() / 10.0;
            self.report(total_segments, downloaded, percent, "DOWNLOADING", None);
        }

        // 3. Write the local playlist last: its presence marks a complete episode
        let manifest = playlist.manifest.into_bytes();
        self.downloaded_bytes += manifest.len() as i64;
        fs::write(&self.playlist_path, &manifest)
            .await
            .map_err(|e| Abort::Failed(format!("Failed to write local playlist: {e}")))?;

        self.persist("COMPLETED", self.downloaded_bytes);
        self.report(total_segments, total_segments, 100.0, "COMPLETED", None);
        Ok(())
    }

    fn is_cancelled(&self) -> bool {
        self.cancel.load(Ordering::Relaxed)
    }

    /// The one place a Download status reaches the store.
    fn persist(&self, status: &str, file_size: i64) {
        let meta = DownloadedEpisodeMeta {
            episode_id: self.spec.episode_id.clone(),
            release_id: self.spec.release_id,
            episode_ordinal: self.spec.ordinal,
            file_path: self.playlist_path.to_string_lossy().to_string(),
            file_size,
            quality: self.spec.quality.clone(),
            opening_start: self.spec.op_start,
            opening_stop: self.spec.op_stop,
            ending_start: self.spec.ed_start,
            ending_stop: self.spec.ed_stop,
            download_status: status.to_string(),
        };
        let _ = self.db.save_downloaded_episode(&meta);
    }

    /// The one place a progress line is built and emitted for a live Episode.
    fn report(
        &self,
        total_segments: usize,
        downloaded_segments: usize,
        percent: f64,
        status: &str,
        error: Option<String>,
    ) {
        emit_progress(
            self.app,
            DownloadProgressEvent::from_spec(
                self.spec,
                Transfer {
                    total_segments,
                    downloaded_segments,
                    downloaded_bytes: self.downloaded_bytes,
                    speed: self.mean_speed(),
                    percent,
                },
                status,
                error,
            ),
        );
    }

    fn mean_speed(&self) -> u64 {
        let elapsed = self.started.elapsed().as_secs_f64();
        if elapsed > 0.0 {
            (self.downloaded_bytes as f64 / elapsed) as u64
        } else {
            0
        }
    }

    async fn cleanup_cancelled(&self) {
        let _ = fs::remove_dir_all(&self.episode_dir).await;
        report_cancelled(
            self.app,
            self.db,
            &self.spec.episode_id,
            self.spec.release_id,
            self.spec.ordinal,
            CANCELLED,
        );
    }

    async fn record_failure(&self, error_msg: String) -> String {
        // A failed episode must not leave a partial folder that looks playable.
        let _ = fs::remove_dir_all(&self.episode_dir).await;
        self.persist("FAILED", 0);

        emit_progress(
            self.app,
            DownloadProgressEvent::terminal(self.spec, "FAILED", &error_msg),
        );

        error_msg
    }
}
