# 22. One IPC adapter for WebView → Rust calls

Date: 2026-12-21

Status: accepted

## Context

Feature modules each repeated the `"__TAURI_INTERNALS__" in window` check and imported `invoke` from `@tauri-apps/api/core` directly. The answer to "there is no backend" differed per call site: a silent return, a `fetch` fallback, or a caught rejection. The UI also runs in a plain browser for catalog work, so a missing backend is a normal state, not an exception every call site should rediscover.

## Decision

- `src/shared/lib/ipc.ts` is the only module that imports `invoke` and the only place that inspects the Tauri runtime.
- It exposes `inTauri()` and `call<T>(command, args)`. Outside Tauri, `call` rejects with a typed `BackendUnavailableError` carrying `code: "backend_unavailable"` and the command name, instead of dropping the request. A backend error passes through unchanged.
- Call sites that need a browser no-op (downloads widget, fullscreen) branch on `inTauri()` locally and say so; call sites with a browser fallback keep their fallback.
- Catalog call sites are not migrated here: they move to the catalog gateway (#95, #96). `tests/test_ipc_call_sites.test.ts` pins the temporary exclusion list, which must end empty when the gateway lands.

## Consequences

- The absent backend is one explicit, typed answer instead of a per-site branch.
- A static scan keeps direct `invoke` imports and runtime sniffing out of `src/` outside the declared gateway exclusions.
- Tests that simulate the Tauri shell must install `__TAURI_INTERNALS__`; `tests/helpers/tauriRuntime.ts` does that.
