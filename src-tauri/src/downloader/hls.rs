use crate::db::models::DownloadedEpisodeMeta;
use crate::db::Database;
use reqwest::header::{HeaderMap, HeaderValue, USER_AGENT};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use tauri::Emitter;
use tokio::fs;

use super::queue::{DownloadQueue, EpisodeTicket};

pub use super::playlist::{
    prepare_local_playlist, segment_file_name, LocalPlaylist, LocalResource,
};

/// The playlist file written into every downloaded episode folder.
pub const PLAYLIST_FILE_NAME: &str = "index.m3u8";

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

/// Episode metadata required to download a single stream.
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

pub struct HlsDownloader {
    client: Client,
    db: Arc<Database>,
    queue: DownloadQueue,
}

impl HlsDownloader {
    pub fn new(db: Arc<Database>) -> Self {
        let mut headers = HeaderMap::new();
        headers.insert(
            USER_AGENT,
            HeaderValue::from_static("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Aniplayer/1.0"),
        );
        let client = Client::builder()
            .default_headers(headers)
            .timeout(std::time::Duration::from_secs(30))
            .build()
            .unwrap_or_else(|_| Client::new());
        Self {
            client,
            db,
            queue: DownloadQueue::new(),
        }
    }

    /// Walks a whole Release serially. The queue ticket is checked between
    /// Episodes, so `cancel_all` stops what is left of the queue and not only
    /// the Episode running at that moment. Starting the same Release again
    /// supersedes this walk instead of racing it.
    pub async fn download_release(
        &self,
        base_dir: &Path,
        release_id: i64,
        episodes: Vec<EpisodeDownloadSpec>,
        app: Option<tauri::AppHandle>,
    ) {
        let queue = self.queue.begin_release(release_id);
        for spec in &episodes {
            if queue.is_cancelled() {
                break;
            }
            let _ = self.download_episode(base_dir, spec, app.clone()).await;
        }
        self.queue.end_release(&queue);
    }

    pub fn cancel_episode(&self, episode_id: &str, app: Option<&tauri::AppHandle>) -> bool {
        if self.queue.cancel_episode(episode_id).is_none() {
            return false;
        }
        let _ = self.db.delete_downloaded_episode(episode_id);
        if let Some(a) = app {
            let _ = a.emit(
                "download-progress",
                DownloadProgressEvent {
                    episode_id: episode_id.to_string(),
                    release_id: 0,
                    episode_ordinal: 0.0,
                    total_segments: 0,
                    downloaded_segments: 0,
                    downloaded_bytes: 0,
                    speed: 0,
                    percent: 0.0,
                    status: "CANCELLED".to_string(),
                    error: Some("Download cancelled by user".to_string()),
                },
            );
        }
        true
    }

    pub fn cancel_all(&self, app: Option<&tauri::AppHandle>) {
        for task in self.queue.cancel_all() {
            let episode_id = task.episode_id();
            let _ = self.db.delete_downloaded_episode(episode_id);
            if let Some(a) = app {
                let _ = a.emit(
                    "download-progress",
                    DownloadProgressEvent {
                        episode_id: episode_id.to_string(),
                        release_id: 0,
                        episode_ordinal: 0.0,
                        total_segments: 0,
                        downloaded_segments: 0,
                        downloaded_bytes: 0,
                        speed: 0,
                        percent: 0.0,
                        status: "CANCELLED".to_string(),
                        error: Some("All downloads cancelled".to_string()),
                    },
                );
            }
        }
    }

    pub async fn download_episode(
        &self,
        base_dir: &Path,
        spec: &EpisodeDownloadSpec,
        app: Option<tauri::AppHandle>,
    ) -> Result<PathBuf, String> {
        let task = self.queue.begin_episode(&spec.episode_id);
        let result = self.run_episode(base_dir, spec, app, &task).await;
        self.queue.end_episode(&task);
        result
    }

    async fn run_episode(
        &self,
        base_dir: &Path,
        spec: &EpisodeDownloadSpec,
        app: Option<tauri::AppHandle>,
        task: &EpisodeTicket,
    ) -> Result<PathBuf, String> {
        let episode_id = spec.episode_id.as_str();
        let release_id = spec.release_id;
        let ordinal = spec.ordinal;
        let m3u8_url = spec.m3u8_url.as_str();
        let quality = spec.quality.as_str();
        let op_start = spec.op_start;
        let op_stop = spec.op_stop;
        let ed_start = spec.ed_start;
        let ed_stop = spec.ed_stop;

        let rel_folder = base_dir.join("downloads").join(release_id.to_string());
        fs::create_dir_all(&rel_folder)
            .await
            .map_err(|e| e.to_string())?;

        // Every episode owns a folder with its playlist and the resources the
        // playlist names, so the player can replay it offline with no network access.
        let episode_dir = rel_folder.join(ordinal.to_string());
        let dest_path = episode_dir.join(PLAYLIST_FILE_NAME);
        let dest_str = dest_path.to_string_lossy().to_string();

        macro_rules! fail {
            ($message:expr) => {{
                return Err(self
                    .record_failure_and_stop(spec, &episode_dir, &dest_str, $message, &app)
                    .await);
            }};
        }

        let legacy_file = rel_folder.join(format!("{}.mp4", ordinal));
        if fs::try_exists(&legacy_file).await.unwrap_or(false) {
            let _ = fs::remove_file(&legacy_file).await;
        }
        let _ = fs::remove_dir_all(&episode_dir).await;
        if let Err(e) = fs::create_dir_all(&episode_dir).await {
            fail!(format!("Failed to create episode folder: {e}"));
        }

        // Record downloading status in DB
        let meta = DownloadedEpisodeMeta {
            episode_id: episode_id.to_string(),
            release_id,
            episode_ordinal: ordinal,
            file_path: dest_str.clone(),
            file_size: 0,
            quality: quality.to_string(),
            opening_start: op_start,
            opening_stop: op_stop,
            ending_start: ed_start,
            ending_stop: ed_stop,
            download_status: "DOWNLOADING".to_string(),
        };
        let _ = self.db.save_downloaded_episode(&meta);

        // Notify initial progress
        if let Some(ref a) = app {
            let _ = a.emit(
                "download-progress",
                DownloadProgressEvent {
                    episode_id: episode_id.to_string(),
                    release_id,
                    episode_ordinal: ordinal,
                    total_segments: 0,
                    downloaded_segments: 0,
                    downloaded_bytes: 0,
                    speed: 0,
                    percent: 0.0,
                    status: "DOWNLOADING".to_string(),
                    error: None,
                },
            );
        }

        if task.is_cancelled() {
            self.cleanup_cancelled(spec, &episode_dir, &app).await;
            return Err("Download cancelled by user".to_string());
        }

        // 1. Fetch and rewrite the media playlist
        let playlist_text = match self.client.get(m3u8_url).send().await {
            Ok(response) => match response.text().await {
                Ok(text) => text,
                Err(e) => {
                    let err_msg = format!("Failed to read m3u8 body: {e}");
                    fail!(err_msg);
                }
            },
            Err(e) => {
                let err_msg = format!("Failed to fetch m3u8 playlist: {e}");
                fail!(err_msg);
            }
        };

        if task.is_cancelled() {
            self.cleanup_cancelled(spec, &episode_dir, &app).await;
            return Err("Download cancelled by user".to_string());
        }

        let playlist = match prepare_local_playlist(&playlist_text, m3u8_url) {
            Ok(playlist) => playlist,
            Err(err_msg) => fail!(err_msg),
        };

        // 2. Download initialization/key resources and media segments.
        let total_segments = playlist.segment_urls.len();
        let mut downloaded_bytes = 0i64;
        let started = std::time::Instant::now();
        let mean_speed = |bytes: i64| -> u64 {
            let elapsed = started.elapsed().as_secs_f64();
            if elapsed > 0.0 {
                (bytes as f64 / elapsed).max(0.0) as u64
            } else {
                0
            }
        };

        for resource in &playlist.resources {
            if task.is_cancelled() {
                self.cleanup_cancelled(spec, &episode_dir, &app).await;
                return Err("Download cancelled by user".to_string());
            }
            let response = match self.client.get(&resource.url).send().await {
                Ok(response) => response,
                Err(e) => fail!(format!("HLS resource network request error: {e}")),
            };
            let bytes = match response.bytes().await {
                Ok(bytes) => bytes,
                Err(e) => fail!(format!("HLS resource bytes read error: {e}")),
            };
            downloaded_bytes += bytes.len() as i64;
            if let Err(e) = fs::write(episode_dir.join(&resource.file_name), &bytes).await {
                fail!(format!("HLS resource file write error: {e}"));
            }
        }

        for (index, segment_url) in playlist.segment_urls.iter().enumerate() {
            if task.is_cancelled() {
                self.cleanup_cancelled(spec, &episode_dir, &app).await;
                return Err("Download cancelled by user".to_string());
            }

            let bytes = match self.client.get(segment_url).send().await {
                Ok(response) => match response.bytes().await {
                    Ok(bytes) => bytes,
                    Err(e) => {
                        let err_msg = format!("Segment {index} bytes read error: {e}");
                        fail!(err_msg);
                    }
                },
                Err(e) => {
                    let err_msg = format!("Segment {index} network request error: {e}");
                    fail!(err_msg);
                }
            };

            if task.is_cancelled() {
                self.cleanup_cancelled(spec, &episode_dir, &app).await;
                return Err("Download cancelled by user".to_string());
            }

            downloaded_bytes += bytes.len() as i64;
            let segment_path = episode_dir.join(segment_file_name(index));
            if let Err(e) = fs::write(&segment_path, &bytes).await {
                let err_msg = format!("File write error: {e}");
                fail!(err_msg);
            }

            let downloaded = index + 1;
            let percent = ((downloaded as f64 / total_segments as f64) * 1000.0).round() / 10.0;

            if let Some(ref a) = app {
                let _ = a.emit(
                    "download-progress",
                    DownloadProgressEvent {
                        episode_id: episode_id.to_string(),
                        release_id,
                        episode_ordinal: ordinal,
                        total_segments,
                        downloaded_segments: downloaded,
                        downloaded_bytes,
                        speed: mean_speed(downloaded_bytes),
                        percent,
                        status: "DOWNLOADING".to_string(),
                        error: None,
                    },
                );
            }
        }

        // 3. Write the local playlist last: its presence marks a complete episode
        let manifest = playlist.manifest.into_bytes();
        downloaded_bytes += manifest.len() as i64;
        if let Err(e) = fs::write(&dest_path, &manifest).await {
            let err_msg = format!("Failed to write local playlist: {e}");
            fail!(err_msg);
        }

        let completed_meta = DownloadedEpisodeMeta {
            episode_id: episode_id.to_string(),
            release_id,
            episode_ordinal: ordinal,
            file_path: dest_str,
            file_size: downloaded_bytes,
            quality: quality.to_string(),
            opening_start: op_start,
            opening_stop: op_stop,
            ending_start: ed_start,
            ending_stop: ed_stop,
            download_status: "COMPLETED".to_string(),
        };
        let _ = self.db.save_downloaded_episode(&completed_meta);

        if let Some(ref a) = app {
            let _ = a.emit(
                "download-progress",
                DownloadProgressEvent {
                    episode_id: episode_id.to_string(),
                    release_id,
                    episode_ordinal: ordinal,
                    total_segments,
                    downloaded_segments: total_segments,
                    downloaded_bytes,
                    speed: mean_speed(downloaded_bytes),
                    percent: 100.0,
                    status: "COMPLETED".to_string(),
                    error: None,
                },
            );
        }

        Ok(dest_path)
    }

    async fn cleanup_cancelled(
        &self,
        spec: &EpisodeDownloadSpec,
        episode_dir: &Path,
        app: &Option<tauri::AppHandle>,
    ) {
        let _ = fs::remove_dir_all(episode_dir).await;
        let _ = self.db.delete_downloaded_episode(&spec.episode_id);

        if let Some(ref a) = app {
            let _ = a.emit(
                "download-progress",
                DownloadProgressEvent {
                    episode_id: spec.episode_id.to_string(),
                    release_id: spec.release_id,
                    episode_ordinal: spec.ordinal,
                    total_segments: 0,
                    downloaded_segments: 0,
                    downloaded_bytes: 0,
                    speed: 0,
                    percent: 0.0,
                    status: "CANCELLED".to_string(),
                    error: Some("Download cancelled by user".to_string()),
                },
            );
        }
    }

    async fn record_failure_and_stop(
        &self,
        spec: &EpisodeDownloadSpec,
        episode_dir: &Path,
        file_path: &str,
        error_msg: String,
        app: &Option<tauri::AppHandle>,
    ) -> String {
        // A failed episode must not leave a partial folder that looks playable.
        let _ = fs::remove_dir_all(episode_dir).await;

        let failed_meta = DownloadedEpisodeMeta {
            episode_id: spec.episode_id.to_string(),
            release_id: spec.release_id,
            episode_ordinal: spec.ordinal,
            file_path: file_path.to_string(),
            file_size: 0,
            quality: spec.quality.to_string(),
            opening_start: spec.op_start,
            opening_stop: spec.op_stop,
            ending_start: spec.ed_start,
            ending_stop: spec.ed_stop,
            download_status: "FAILED".to_string(),
        };
        let _ = self.db.save_downloaded_episode(&failed_meta);

        if let Some(ref a) = app {
            let _ = a.emit(
                "download-progress",
                DownloadProgressEvent {
                    episode_id: spec.episode_id.to_string(),
                    release_id: spec.release_id,
                    episode_ordinal: spec.ordinal,
                    total_segments: 0,
                    downloaded_segments: 0,
                    downloaded_bytes: 0,
                    speed: 0,
                    percent: 0.0,
                    status: "FAILED".to_string(),
                    error: Some(error_msg.clone()),
                },
            );
        }

        error_msg
    }
}
