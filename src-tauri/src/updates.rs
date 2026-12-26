use crate::AppState;
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Manager};
use tauri_plugin_updater::{Update, UpdaterExt};

struct PendingUpdate(Mutex<Option<(Update, Vec<u8>)>>);

pub fn check(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        match download(&app).await {
            Ok(Some(package)) => {
                app.manage(PendingUpdate(Mutex::new(Some(package))));
            }
            Ok(None) => {}
            Err(error) => eprintln!("Update check failed: {error}"),
        }
    });
}

async fn download(app: &AppHandle) -> tauri_plugin_updater::Result<Option<(Update, Vec<u8>)>> {
    let updater = app
        .updater_builder()
        .timeout(Duration::from_secs(120))
        .restart_after_install(false)
        .build()?;
    let Some(update) = updater.check().await? else {
        return Ok(None);
    };
    let bytes = update.download(|_, _| {}, || {}).await?;
    Ok(Some((update, bytes)))
}

// Wait for normal shutdown so playback and downloads can finish before NSIS takes over.
pub fn install(app: &AppHandle) {
    let Some(pending) = app.try_state::<PendingUpdate>() else {
        return;
    };
    let Some((update, bytes)) = pending.0.lock().ok().and_then(|mut slot| slot.take()) else {
        return;
    };
    let state = app.state::<AppState>();
    let backup = state.app_dir.join("data").join("aniplayer.pre-update.db");
    if let Err(error) = state.db.backup_for_update(&backup) {
        eprintln!("Update skipped because database backup failed: {error}");
        return;
    }
    if let Err(error) = update.install(bytes) {
        eprintln!("Update installation failed: {error}");
    }
}
