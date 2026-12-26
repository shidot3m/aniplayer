# 0040. Keep NSIS updates in their registered directory

Accepted. Extends ADR 0039.

Tauri CLI 2.12.4 checks machine-wide WiX registrations before its per-user NSIS entry. A leftover MSI with the same product and publisher triggered Windows Installer removal confirmation when the updater was replacing an existing NSIS installation.

Use the [upstream NSIS template](https://github.com/tauri-apps/tauri/blob/tauri-cli-v2.12.4/crates/tauri-bundler/src/bundle/windows/nsis/installer.nsi) under its MIT license. In FindWixInstall, an /UPDATE with a matching registered InstallLocation, installed executable and NSIS uninstaller returns before enumerating MSI entries. Manual MSI migration keeps the native confirmation. Reconcile this branch with upstream when updating the CLI.
