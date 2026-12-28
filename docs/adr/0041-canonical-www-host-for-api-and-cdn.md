# 0041. Use the canonical www host for the API and CDN

Accepted. Amends ADR 0032: the default CDN origin is `https://www.aniliberty.top`.

AniLiberty's canonical host is `https://www.aniliberty.top` (the apex redirects site traffic there and its docs live there), but the bare `https://aniliberty.top` host streams large responses at about 1–2 KB/s: `anime/releases/latest?limit=24` and `anime/schedule/week` do not finish within the Rust client's 15 s timeout, so the home catalog shows empty placeholders. On `www` those answers arrive in under a second, and artwork arrives in milliseconds.

The canonical host answers CORS with the malformed `Access-Control-Allow-Origin: www.aniliberty.top` instead of reflecting the caller, while the bare host reflects any origin. Cross-origin browser fetches therefore work only against the bare host.

- **Rust API client** defaults to `https://www.aniliberty.top/api/v1`; inside Tauri it is the primary transport and has no CORS to obey. `ANILIBERTY_API_URL` still overrides it.
- **Rust artwork client and the frontend CDN base** default to `https://www.aniliberty.top`; images and IPC artwork fetches do not need CORS. `ANILIBERTY_CDN_URL` and `VITE_CDN_URL` still override them and must stay the same origin.
- **Browser API adapter** stays on `https://aniliberty.top/api/v1` because of the CORS defect; it is the transport for `bun run dev` and the HTTP fallback outside the Tauri IPC path. `VITE_API_URL` still overrides it.
- **Catalog lists accept both API shapes.** `/anime/releases/latest` answers a bare array without `page` and `{ data, meta }` with it, per the v1 docs; the Rust client and the catalog gateway unwrap both.

The probes in `scripts/` use the canonical host too. `test_api` now points its franchise check at release 8452 after 10128 began returning 404.
