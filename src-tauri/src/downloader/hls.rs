use crate::db::Database;
use reqwest::header::{HeaderMap, HeaderValue, USER_AGENT};
use reqwest::Client;
use std::future::Future;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use super::episode::{report_cancelled, EpisodeDownload, EpisodeDownloadSpec};
use super::queue::DownloadQueue;

/// Starts and cancels HLS downloads. The queue state lives in [`DownloadQueue`]
/// and one Episode's fetch/write/persist/report in [`EpisodeDownload`]; this is
/// the orchestration between them.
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

    /// Registers the Release queue and returns the walk that downloads it. The
    /// registration happens here, synchronously, before the caller spawns the
    /// walk: two rapid starts supersede in the order the user made them, and a
    /// cancel that lands right after the spawn still reaches the queue. The
    /// ticket is checked between Episodes, so `cancel_all` stops what is left
    /// of the queue and not only the Episode running at that moment.
    pub fn start_release(
        self: Arc<Self>,
        base_dir: PathBuf,
        release_id: i64,
        episodes: Vec<EpisodeDownloadSpec>,
        app: Option<tauri::AppHandle>,
    ) -> impl Future<Output = ()> + 'static {
        let queue = self.queue.begin_release(release_id);
        async move {
            for spec in &episodes {
                if queue.is_cancelled() {
                    break;
                }
                let _ = self.download_episode(&base_dir, spec, app.clone()).await;
            }
            self.queue.end_release(&queue);
        }
    }

    pub async fn download_episode(
        &self,
        base_dir: &Path,
        spec: &EpisodeDownloadSpec,
        app: Option<tauri::AppHandle>,
    ) -> Result<PathBuf, String> {
        let ticket = self.queue.begin_episode(&spec.episode_id);
        let result = EpisodeDownload::new(
            &self.client,
            &self.db,
            base_dir,
            spec,
            ticket.cancel_flag(),
            app.as_ref(),
        )
        .run()
        .await;
        self.queue.end_episode(&ticket);
        result
    }

    pub fn cancel_episode(&self, episode_id: &str, app: Option<&tauri::AppHandle>) -> bool {
        if self.queue.cancel_episode(episode_id).is_none() {
            return false;
        }
        report_cancelled(
            app,
            &self.db,
            episode_id,
            0,
            0.0,
            "Download cancelled by user",
        );
        true
    }

    pub fn cancel_all(&self, app: Option<&tauri::AppHandle>) {
        for task in self.queue.cancel_all() {
            report_cancelled(
                app,
                &self.db,
                task.episode_id(),
                0,
                0.0,
                "All downloads cancelled",
            );
        }
    }
}
