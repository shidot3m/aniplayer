//! Silent, signed self-update for Windows, shared by the portable and NSIS channels.
//!
//! The app asks GitHub for the newest versioned release at launch, verifies the
//! signature of the standalone executable with the embedded minisign key, and
//! replaces its own `aniplayer.exe` before the window appears. State in `data/`
//! and `downloads/` is never touched.
//! See [ADR 0043](../../docs/adr/0043-versioned-releases-and-silent-self-update.md).

use std::path::{Path, PathBuf};
use std::process::{Command, ExitCode, Stdio};
use std::time::Duration;

use base64::{engine::general_purpose::STANDARD, Engine as _};
use minisign_verify::{PublicKey, Signature};
use serde::Deserialize;
use tokio::io::AsyncWriteExt;

const LATEST_RELEASE_API: &str = "https://api.github.com/repos/shidot3m/aniplayer/releases/latest";
const PORTABLE_EXE_ASSET: &str = "Aniplayer-portable.exe";
const PORTABLE_SIG_ASSET: &str = "Aniplayer-portable.exe.sig";

/// Minisign public key paired with `TAURI_SIGNING_PRIVATE_KEY` in the release workflow.
const UPDATE_PUBLIC_KEY: &str = "dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IDQxMzYzQjQxQjNFRTFDMDAKUldRQUhPNnpRVHMyUWVycEdiR2M0UjJkUEw0TzhkQUMvbTFaTklnRlREcEV0Tk1qdlY0SW9JdjkK";

/// Stable internal protocol between the running executable and the staged one.
const APPLY_UPDATE_ARG: &str = "--apply-update";
const STAGED_EXE: &str = "aniplayer.update.exe";
const STAGED_SIG: &str = "aniplayer.update.sig";
const OLD_EXE: &str = "aniplayer.old.exe";

const API_TIMEOUT: Duration = Duration::from_secs(10);
const DOWNLOAD_TIMEOUT: Duration = Duration::from_secs(60);
const SWAP_ATTEMPTS: usize = 40;
const SWAP_RETRY: Duration = Duration::from_millis(250);

/// `DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP | CREATE_NO_WINDOW`.
const HIDDEN_DETACHED: u32 = 0x0000_0008 | 0x0000_0200 | 0x0800_0000;
/// Standard Win32 `SYNCHRONIZE` access right, used to wait for the parent process.
const SYNCHRONIZE: u32 = 0x0010_0000;

#[derive(Deserialize)]
struct Release {
    tag_name: String,
    #[serde(default)]
    draft: bool,
    #[serde(default)]
    prerelease: bool,
    assets: Vec<ReleaseAsset>,
}

#[derive(Deserialize)]
struct ReleaseAsset {
    name: String,
    browser_download_url: String,
}

/// Parses `v1.2.3` or `1.2.3` into its numeric components.
fn parse_version(version: &str) -> Option<[u32; 3]> {
    let version = version.strip_prefix('v').unwrap_or(version);
    let parts: Vec<&str> = version.split('.').collect();
    if parts.len() != 3
        || parts
            .iter()
            .any(|part| part.is_empty() || !part.bytes().all(|b| b.is_ascii_digit()))
    {
        return None;
    }
    Some([
        parts[0].parse().ok()?,
        parts[1].parse().ok()?,
        parts[2].parse().ok()?,
    ])
}

fn is_newer(candidate: &str, current: &str) -> bool {
    match (parse_version(candidate), parse_version(current)) {
        (Some(candidate), Some(current)) => candidate > current,
        _ => false,
    }
}

/// Checks for a newer versioned release and, if one is verified, hands off to
/// the staged executable to replace this one. Returns `true` when the caller
/// must exit immediately so the helper can swap the file.
pub fn run_startup_update() -> bool {
    let app_dir = crate::startup::app_dir();
    cleanup(&app_dir);
    match check_and_stage(&app_dir) {
        Ok(Some(staged)) => {
            let current = match std::env::current_exe() {
                Ok(path) => path,
                Err(error) => {
                    eprintln!("Update skipped: could not locate the running executable: {error}");
                    cleanup(&app_dir);
                    return false;
                }
            };
            spawn_hidden(
                &staged,
                &[APPLY_UPDATE_ARG, &std::process::id().to_string()],
            )
            .arg(&current)
            .spawn()
            .is_ok()
        }
        Ok(None) => false,
        Err(error) => {
            eprintln!("Update check skipped: {error}");
            cleanup(&app_dir);
            false
        }
    }
}

/// Parses the `--apply-update <pid> <target>` protocol used by the staged exe.
pub fn apply_update_args(args: &[String]) -> Option<(u32, PathBuf)> {
    if args.len() != 4 || args[1] != APPLY_UPDATE_ARG {
        return None;
    }
    Some((args[2].parse().ok()?, PathBuf::from(&args[3])))
}

/// Runs in the staged (new) executable: waits for the old process to exit,
/// swaps itself into place, removes the old file, and starts the updated app.
pub fn apply_update(parent_pid: u32, target: PathBuf) -> ExitCode {
    let staged = match std::env::current_exe() {
        Ok(path) => path,
        Err(error) => {
            eprintln!("Update failed: could not locate the staged executable: {error}");
            return ExitCode::FAILURE;
        }
    };
    wait_for_exit(parent_pid);
    let old = old_exe_path(&target);
    let mut swapped = false;
    for _ in 0..SWAP_ATTEMPTS {
        if std::fs::rename(&target, &old).is_ok() {
            if std::fs::rename(&staged, &target).is_ok() {
                swapped = true;
                remove_with_retry(&old);
            } else if let Err(error) = std::fs::rename(&old, &target) {
                eprintln!("Update failed: could not restore the previous executable: {error}");
            }
            break;
        }
        std::thread::sleep(SWAP_RETRY);
    }
    if !swapped {
        let _ = std::fs::remove_file(&staged);
        eprintln!("Update could not replace the running executable; starting the installed copy");
    }
    if let Err(error) = spawn_hidden(&target, &[]).spawn() {
        eprintln!("Update finished but the application could not start: {error}");
        return ExitCode::FAILURE;
    }
    if swapped {
        ExitCode::SUCCESS
    } else {
        ExitCode::FAILURE
    }
}

fn check_and_stage(app_dir: &Path) -> Result<Option<PathBuf>, String> {
    let runtime = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .map_err(|error| error.to_string())?;
    runtime.block_on(download_update(app_dir))
}

async fn download_update(app_dir: &Path) -> Result<Option<PathBuf>, String> {
    let mut headers = reqwest::header::HeaderMap::new();
    headers.insert(
        reqwest::header::USER_AGENT,
        reqwest::header::HeaderValue::from_static("aniplayer-updater"),
    );
    headers.insert(
        reqwest::header::ACCEPT,
        reqwest::header::HeaderValue::from_static("application/vnd.github+json"),
    );
    let client = reqwest::Client::builder()
        .default_headers(headers)
        .timeout(DOWNLOAD_TIMEOUT)
        .build()
        .map_err(|error| error.to_string())?;

    let response = client
        .get(LATEST_RELEASE_API)
        .timeout(API_TIMEOUT)
        .send()
        .await
        .and_then(|response| response.error_for_status())
        .map_err(|error| format!("could not query releases: {error}"))?;
    let release: Release = response
        .json()
        .await
        .map_err(|error| format!("could not parse the release response: {error}"))?;

    let version = release
        .tag_name
        .strip_prefix('v')
        .filter(|version| parse_version(version).is_some())
        .ok_or_else(|| format!("unexpected release tag: {}", release.tag_name))?;
    if release.draft || release.prerelease || !is_newer(version, env!("CARGO_PKG_VERSION")) {
        return Ok(None);
    }
    let exe_url = asset_url(&release, PORTABLE_EXE_ASSET)?;
    let sig_url = asset_url(&release, PORTABLE_SIG_ASSET)?;

    let data_dir = app_dir.join("data");
    let staged_exe = data_dir.join(STAGED_EXE);
    let staged_sig = data_dir.join(STAGED_SIG);
    download_to(&client, exe_url, &staged_exe).await?;
    if let Err(error) = download_to(&client, sig_url, &staged_sig).await {
        let _ = std::fs::remove_file(&staged_exe);
        return Err(error);
    }
    if let Err(error) = verify_signature(&staged_exe, &staged_sig, version) {
        let _ = std::fs::remove_file(&staged_exe);
        let _ = std::fs::remove_file(&staged_sig);
        return Err(error);
    }
    Ok(Some(staged_exe))
}

fn asset_url<'a>(release: &'a Release, name: &str) -> Result<&'a str, String> {
    release
        .assets
        .iter()
        .find(|asset| asset.name == name)
        .map(|asset| asset.browser_download_url.as_str())
        .ok_or_else(|| format!("release {} is missing {name}", release.tag_name))
}

async fn download_to(client: &reqwest::Client, url: &str, dest: &Path) -> Result<(), String> {
    let part = dest.with_extension("part");
    if let Some(parent) = dest.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|error| format!("could not create {}: {error}", parent.display()))?;
    }
    let result = async {
        let mut response = client
            .get(url)
            .send()
            .await
            .and_then(|response| response.error_for_status())
            .map_err(|error| format!("could not download {url}: {error}"))?;
        let mut file = tokio::fs::File::create(&part)
            .await
            .map_err(|error| format!("could not write {}: {error}", part.display()))?;
        while let Some(chunk) = response
            .chunk()
            .await
            .map_err(|error| format!("could not read {url}: {error}"))?
        {
            file.write_all(&chunk)
                .await
                .map_err(|error| format!("could not write {}: {error}", part.display()))?;
        }
        file.flush()
            .await
            .map_err(|error| format!("could not flush {}: {error}", part.display()))?;
        drop(file);
        tokio::fs::rename(&part, dest)
            .await
            .map_err(|error| format!("could not finish {}: {error}", dest.display()))
    }
    .await;
    if result.is_err() {
        let _ = tokio::fs::remove_file(&part).await;
    }
    result
}

fn verify_signature(exe: &Path, sig: &Path, expected_version: &str) -> Result<(), String> {
    verify_signature_with_key(exe, sig, expected_version, UPDATE_PUBLIC_KEY)
}

fn verify_signature_with_key(
    exe: &Path,
    sig: &Path,
    expected_version: &str,
    public_key_b64: &str,
) -> Result<(), String> {
    // The public key is the base64 encoding of the minisign `.pub` file
    // (untrusted comment line + 42-byte key line), as Tauri's updater pubkey is.
    let key_bytes = STANDARD
        .decode(public_key_b64.trim())
        .map_err(|error| format!("invalid embedded update key encoding: {error}"))?;
    let key_text = std::str::from_utf8(&key_bytes)
        .map_err(|error| format!("invalid embedded update key text: {error}"))?;
    let public_key = PublicKey::decode(key_text)
        .map_err(|error| format!("invalid embedded update key: {error}"))?;
    let encoded = std::fs::read_to_string(sig)
        .map_err(|error| format!("could not read the signature: {error}"))?;
    let decoded = STANDARD
        .decode(encoded.trim())
        .map_err(|error| format!("invalid signature encoding: {error}"))?;
    let text = std::str::from_utf8(&decoded)
        .map_err(|error| format!("invalid signature text: {error}"))?;
    let signature =
        Signature::decode(text).map_err(|error| format!("invalid minisign signature: {error}"))?;
    if !signature
        .trusted_comment()
        .contains(&format!("version:{expected_version}"))
    {
        return Err("signature is not bound to the announced version".into());
    }
    // `tauri signer` emits legacy Ed25519 signatures (`Ed`), which verify in
    // memory; `verify_stream` only accepts the prehashed `ED` / SLH-DSA variants.
    let bytes =
        std::fs::read(exe).map_err(|error| format!("could not read the update: {error}"))?;
    public_key
        .verify(&bytes, &signature, false)
        .map_err(|error| format!("update signature verification failed: {error}"))
}

fn cleanup(app_dir: &Path) {
    let data_dir = app_dir.join("data");
    for name in [STAGED_EXE, STAGED_SIG] {
        let _ = std::fs::remove_file(data_dir.join(name));
    }
    let _ = std::fs::remove_file(data_dir.join("aniplayer.update.part"));
    let _ = std::fs::remove_file(data_dir.join("aniplayer.update.sig.part"));
    remove_with_retry(&old_exe_path(&app_dir.join("aniplayer.exe")));
}

fn old_exe_path(target: &Path) -> PathBuf {
    target.with_file_name(OLD_EXE)
}

fn remove_with_retry(path: &Path) {
    for _ in 0..SWAP_ATTEMPTS {
        if !path.exists() || std::fs::remove_file(path).is_ok() {
            return;
        }
        std::thread::sleep(SWAP_RETRY);
    }
}

fn spawn_hidden(program: &Path, args: &[&str]) -> Command {
    use std::os::windows::process::CommandExt;

    let mut command = Command::new(program);
    command
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .creation_flags(HIDDEN_DETACHED);
    command
}

fn wait_for_exit(parent_pid: u32) {
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::Threading::{OpenProcess, WaitForSingleObject, INFINITE};

    // SAFETY: the handle is checked before use and always closed; waiting on a
    // process handle with SYNCHRONIZE needs no memory access into the process.
    let handle = unsafe { OpenProcess(SYNCHRONIZE, 0, parent_pid) };
    if handle.is_null() {
        return;
    }
    unsafe {
        _ = WaitForSingleObject(handle, INFINITE);
        _ = CloseHandle(handle);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compares_versioned_tags_numerically() {
        assert!(is_newer("v1.0.5", "1.0.4"));
        assert!(is_newer("v1.1.0", "1.0.9"));
        assert!(is_newer("v2.0.0", "1.9.9"));
        assert!(!is_newer("v1.0.4", "1.0.4"));
        assert!(!is_newer("v1.0.3", "1.0.4"));
        assert!(!is_newer("v1.0.10", "v1.0.9x"));
        assert!(!is_newer("latest", "1.0.4"));
        assert_eq!(parse_version("v1.0.5"), Some([1, 0, 5]));
    }

    #[test]
    fn verifies_a_tauri_signer_signature_and_its_version_binding() {
        // Fixture: `tauri signer sign --app-version 1.0.6` over b"test" with TEST_PUBLIC_KEY.
        const TEST_PUBLIC_KEY: &str = "dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IDdEODBCNjM3NTMzQjYzMDcKUldRSFl6dFRON2FBZldhNXFTa0ZTTnczUWYzWG5CNjBhNjhoUEVMaEVYRmVmdnk1dkRBT2hXSUcK";
        const TEST_SIGNATURE: &str = "dW50cnVzdGVkIGNvbW1lbnQ6IHNpZ25hdHVyZSBmcm9tIHRhdXJpIHNlY3JldCBrZXkKUlVRSFl6dFRON2FBZlFVdVRteVZvT3ROeUhjYWg2bEZoOUNFUUl5bGZJT241YUg3NHRGUEUxMUZucXN0QXp1cFVVazRzWE5UdnAwVVlGV1dhNGRkRGFjVG9kcjZwOXJYRlFZPQp0cnVzdGVkIGNvbW1lbnQ6IHRpbWVzdGFtcDoxNzk4NDk1NjMxCWZpbGU6c2FtcGxlLmJpbgl2ZXJzaW9uOjEuMC42CnQwY3duTTQySFVqb1ROTFFtTGEyR0FzNmVmTldCUWlJNjZacHlSbE1sTWlVVTBCMmJ1SDlCd3VibnFsd0hUbytxUHY4SkRKenV5blliMytoRkRrakJRPT0K";

        let dir =
            std::env::temp_dir().join(format!("aniplayer-update-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let exe = dir.join("sample.bin");
        let sig = dir.join("sample.bin.sig");
        std::fs::write(&exe, b"test").unwrap();
        std::fs::write(&sig, TEST_SIGNATURE).unwrap();

        verify_signature_with_key(&exe, &sig, "1.0.6", TEST_PUBLIC_KEY).unwrap();
        assert!(verify_signature_with_key(&exe, &sig, "1.0.7", TEST_PUBLIC_KEY).is_err());
        std::fs::write(&exe, b"tampered").unwrap();
        assert!(verify_signature_with_key(&exe, &sig, "1.0.6", TEST_PUBLIC_KEY).is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn parses_the_helper_protocol() {
        let args = vec![
            "aniplayer.exe".into(),
            APPLY_UPDATE_ARG.into(),
            "4242".into(),
            "C:\\Aniplayer\\aniplayer.exe".into(),
        ];
        assert_eq!(
            apply_update_args(&args),
            Some((4242, PathBuf::from("C:\\Aniplayer\\aniplayer.exe")))
        );
        assert_eq!(apply_update_args(&args[..2]), None);
        assert_eq!(apply_update_args(&[]), None);
    }
}
