# 23. One settings module: typed schema and an adapter seam

Date: 2026-12-21

Status: accepted

## Context

Settings were stored through three paths: synchronous `localStorage` reads at store creation, per-key `db_get_setting` calls at startup, and setters that wrote `localStorage` and `db_save_setting` themselves. Every Setting repeated its default, its parsing and its two writes, so the copies could disagree and a broken stored value was handled differently at each path.

## Decision

- `src/features/player/state/settings/settingsSchema.ts` declares every persisted Setting once: storage key, default, parse, validate and serialize. It is the only source of truth for those rules.
- `loadSettings()` reads the whole row set in one adapter call and applies the schema; an unknown key or a value the schema cannot validate falls back to the default instead of failing the start.
- `saveSetting(key, value)` validates and writes one row. Setters no longer touch storage directly.
- The adapter is the seam. Inside Tauri it is the SQLite `app_settings` table through the IPC adapter (`db_get_settings` / `db_save_setting`); in the plain-browser mode it is `aniplayer_`-namespaced browser storage. The adapter owns its physical key space, so existing rows on both sides keep their names.
- The Rust store exposes the bulk read; the per-key read command is removed.

## Consequences

- Volume is the tracer bullet: it is initialized at startup, changed from the player and the Settings tab, clamped to 0..100, and restored after a restart through the same path.
- A new Setting costs one schema declaration and its store wiring, not a third copy of read and write logic.
- The browser mode keeps working without a backend: the same schema reads and writes browser storage when the Tauri runtime is absent.
