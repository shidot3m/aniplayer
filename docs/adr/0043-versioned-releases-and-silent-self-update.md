# 0043. Versioned releases and silent self-update by replacing the executable

Supersedes: ADR 0039. Amends ADR 0016 and ADR 0020.

Accepted.

Every release is an immutable `vX.Y.Z` tag; there is no rolling `latest` release, no
`workflow_dispatch` publish, and no `latest.json`. GitHub marks the newest versioned
tag as latest. `release.yml` runs only on `push: tags ["v*"]`, refuses a tag that
disagrees with `tauri.conf.json`, and uses `gh release create --verify-tag` so an
existing release cannot be overwritten. Each release publishes `Aniplayer-portable.zip`,
`Aniplayer-portable.exe`, `Aniplayer-portable.exe.sig`, `Aniplayer-setup.exe` and
`SHA256SUMS.txt`; `scripts/verify_release.py` checks all four binaries and the version
binding of the signature before and after upload. The NSIS installer remains for first
installs (Start Menu shortcut and uninstall entry), not for updates.

On every launch, `src-tauri/src/updates.rs` asks GitHub's `/releases/latest` endpoint for
the newest versioned release (10 s API timeout) and compares it numerically with
`CARGO_PKG_VERSION`. On a higher version it downloads `Aniplayer-portable.exe` and its
minisign signature into `data/` and verifies the signature with the public key embedded
in the Rust code — the same public key formerly shipped in `tauri.conf.json`, never a
secret. The signature's trusted comment must bind the announced version. A missing
signature, bad version binding, failed verification, or network error leaves the current
installation untouched and starts it normally.

After verification, the launcher spawns the staged executable with the internal
`--apply-update <parent_pid> <target_exe>` protocol and exits immediately. The staged
process waits for the parent handle to exit, renames the running `aniplayer.exe` to
`aniplayer.old.exe`, moves itself into place, deletes the old file, and starts the updated
executable without a window. `data/` and `downloads/` are never moved or rewritten, so
portable and per-user NSIS installs share one update path and need no SQLite backup or
NSIS reinstall. `tauri-plugin-updater`, `plugins.updater`, `app_is_installed`, the
portable ZIP banner in `DesktopFrame`, and the `aniplayer.pre-update.db` step of updates
are gone; `startup.rs` keeps the recovery check for backups left by older versions.

The private minisign key stays in the `TAURI_SIGNING_PRIVATE_KEY` repository secret and
is used only during the release workflow to sign the standalone executable with
`tauri signer sign --app-version`. The public key is intentionally public: it is the
verification key every client must carry. Rotating the signing key requires shipping a
new build with the new public key, as before.
