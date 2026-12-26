# 0039. Signed Windows updates on normal exit

Accepted. Amends the rolling asset set in ADR 0016.

The per-user NSIS channel checks the fixed latest tag using tauri-plugin-updater 2.14.1. The release workflow signs the installer using TAURI_SIGNING_PRIVATE_KEY and publishes latest.json last. The public key ships in tauri.conf.json. Only a higher SemVer and a valid signature qualify. Version tags remain archival. Increase the application version across all manifests before publishing a new update.

The Rust host owns the updater. No updater commands are granted to the webview. A verified download waits for normal exit. SQLite online backup must succeed before installation. The existing database stays beside the executable. If the primary file disappears while the snapshot exists, startup reports the recovery path instead of creating an empty library.

The portable channel has no NSIS uninstaller beside its executable. It offers the ZIP link so installation cannot move the user to a different data directory.
