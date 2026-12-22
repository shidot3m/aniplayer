pub mod artwork;
pub mod client;
pub mod models;

pub use artwork::ArtworkService;
pub use client::AnilibriaClient;

/// The browser-shaped User-Agent the AniLiberty API and CDN see, from Rust and from the
/// WebView alike; one string so the two clients cannot drift.
pub(crate) const BROWSER_USER_AGENT: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Aniplayer/1.0";
