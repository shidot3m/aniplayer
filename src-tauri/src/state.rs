use std::path::PathBuf;
use std::sync::Arc;

use crate::api::{AnilibriaClient, ArtworkService};
use crate::db::Database;
use crate::downloader::HlsDownloader;

pub struct AppState {
    pub db: Arc<Database>,
    pub api: Arc<AnilibriaClient>,
    pub artwork: Arc<ArtworkService>,
    pub downloader: Arc<HlsDownloader>,
    pub app_dir: PathBuf,
}

impl AppState {
    pub fn is_installed(&self) -> bool {
        self.app_dir.join("uninstall.exe").is_file()
    }
}
