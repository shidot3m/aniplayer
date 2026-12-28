use std::collections::HashMap;
use std::future::Future;
use std::pin::Pin;
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;

use reqwest::redirect::Policy;
use reqwest::{Client, Url};
use serde::ser::{SerializeStruct, Serializer};
use serde::Serialize;
use thiserror::Error;

/// One artwork image is small; the cap keeps a hostile or broken CDN answer from filling memory.
const MAX_ARTWORK_BYTES: usize = 4 * 1024 * 1024;
/// The in-process cache holds a handful of artwork images; the least recently used leaves first.
const MAX_CACHE_BYTES: usize = 24 * 1024 * 1024;
const REQUEST_TIMEOUT: Duration = Duration::from_secs(10);
const MAX_REDIRECTS: usize = 3;
const DEFAULT_CDN_BASE: &str = "https://www.aniliberty.top";

/// Configuration of the artwork client: the CDN origin the allowlist accepts and the two
/// memory bounds.
#[derive(Debug, Clone)]
pub struct ArtworkConfig {
    pub cdn_base: Url,
    pub max_artwork_bytes: usize,
    pub max_cache_bytes: usize,
}

impl Default for ArtworkConfig {
    fn default() -> Self {
        Self {
            cdn_base: Url::parse(DEFAULT_CDN_BASE).expect("the default CDN base is a valid URL"),
            max_artwork_bytes: MAX_ARTWORK_BYTES,
            max_cache_bytes: MAX_CACHE_BYTES,
        }
    }
}

impl ArtworkConfig {
    /// The default configuration with the CDN origin overridable by `ANILIBERTY_CDN_URL`.
    /// The frontend's CDN base is a build-time `VITE_CDN_URL`; a deployment that changes it
    /// must set the same origin here. An override that does not parse is ignored.
    pub fn from_env() -> Self {
        let mut config = Self::default();
        if let Some(cdn_base) = std::env::var("ANILIBERTY_CDN_URL")
            .ok()
            .and_then(|raw| Url::parse(&raw).ok())
        {
            config.cdn_base = cdn_base;
        }
        config
    }
}

/// Everything the artwork command can answer with, as a typed value instead of a string.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum ArtworkError {
    #[error("artwork URL is not valid: {reason}")]
    InvalidUrl { reason: String },
    #[error("artwork URL must use https")]
    NotHttps,
    #[error("artwork URL is outside the AniLiberty CDN")]
    NotAllowed,
    #[error("artwork request failed: {reason}")]
    Request { reason: String },
    #[error("artwork request timed out")]
    Timeout,
    #[error("artwork is larger than {limit} bytes")]
    TooLarge { limit: usize },
    #[error("artwork response answered HTTP {status}")]
    HttpStatus { status: u16 },
}

impl ArtworkError {
    /// The stable machine-readable tag the WebView switches on.
    pub fn code(&self) -> &'static str {
        match self {
            Self::InvalidUrl { .. } => "invalid_url",
            Self::NotHttps => "not_https",
            Self::NotAllowed => "not_allowed",
            Self::Request { .. } => "request",
            Self::Timeout => "timeout",
            Self::TooLarge { .. } => "too_large",
            Self::HttpStatus { .. } => "http_status",
        }
    }
}

impl Serialize for ArtworkError {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        let mut error = serializer.serialize_struct("ArtworkError", 2)?;
        error.serialize_field("code", self.code())?;
        error.serialize_field("message", &self.to_string())?;
        error.end()
    }
}

/// Whether `candidate` is an https URL on the CDN base's origin and inside its path.
/// Compared field by field: a string suffix check would accept `aniliberty.top.example.com`.
fn is_under_base(cdn_base: &Url, candidate: &Url) -> bool {
    if candidate.scheme() != "https" || cdn_base.scheme() != "https" {
        return false;
    }
    if candidate.host_str() != cdn_base.host_str() {
        return false;
    }
    if candidate.port_or_known_default() != cdn_base.port_or_known_default() {
        return false;
    }
    if !candidate.username().is_empty() || candidate.password().is_some() {
        return false;
    }
    let base_path = cdn_base.path().trim_end_matches('/');
    if base_path.is_empty() {
        return true;
    }
    match candidate.path().strip_prefix(base_path) {
        Some(rest) => rest.is_empty() || rest.starts_with('/'),
        None => false,
    }
}

/// The one URL policy for artwork: https only, under the CDN base.
pub fn validate_artwork_url(cdn_base: &Url, raw_url: &str) -> Result<Url, ArtworkError> {
    let url = Url::parse(raw_url).map_err(|error| ArtworkError::InvalidUrl {
        reason: error.to_string(),
    })?;
    if url.scheme() != "https" {
        return Err(ArtworkError::NotHttps);
    }
    if !is_under_base(cdn_base, &url) {
        return Err(ArtworkError::NotAllowed);
    }
    Ok(url)
}

pub type BoxFuture<'a, T> = Pin<Box<dyn Future<Output = T> + Send + 'a>>;

/// The byte source behind the artwork service. The seam exists so the allowlist, the size
/// limit and the cache are testable without a network.
pub trait ArtworkSource: Send + Sync {
    fn fetch<'a>(&'a self, url: &'a Url) -> BoxFuture<'a, Result<Vec<u8>, ArtworkError>>;
}

/// The real source: one GET with a bounded body, a timeout and redirects that stay inside
/// the allowlist.
pub struct HttpArtworkSource {
    client: Client,
    max_bytes: usize,
}

impl HttpArtworkSource {
    pub fn new(cdn_base: Url, max_bytes: usize) -> Result<Self, ArtworkError> {
        let allowlist = cdn_base;
        let redirects = Policy::custom(move |attempt| {
            if attempt.previous().len() >= MAX_REDIRECTS
                || !is_under_base(&allowlist, attempt.url())
            {
                attempt.stop()
            } else {
                attempt.follow()
            }
        });
        let mut headers = reqwest::header::HeaderMap::new();
        headers.insert(
            reqwest::header::USER_AGENT,
            reqwest::header::HeaderValue::from_static(crate::api::BROWSER_USER_AGENT),
        );
        let client = Client::builder()
            .default_headers(headers)
            .timeout(REQUEST_TIMEOUT)
            .redirect(redirects)
            .build()
            .map_err(|error| ArtworkError::Request {
                reason: error.to_string(),
            })?;
        Ok(Self { client, max_bytes })
    }
}

impl ArtworkSource for HttpArtworkSource {
    fn fetch<'a>(&'a self, url: &'a Url) -> BoxFuture<'a, Result<Vec<u8>, ArtworkError>> {
        Box::pin(async move {
            let mut response = self
                .client
                .get(url.as_str())
                .send()
                .await
                .map_err(request_error)?;
            let status = response.status();
            if !status.is_success() {
                return Err(ArtworkError::HttpStatus {
                    status: status.as_u16(),
                });
            }
            if let Some(length) = response.content_length() {
                if length > self.max_bytes as u64 {
                    return Err(ArtworkError::TooLarge {
                        limit: self.max_bytes,
                    });
                }
            }
            // Stream instead of `bytes()`: a server that lies about Content-Length must not
            // be able to allocate past the limit.
            let capacity = response
                .content_length()
                .map(|length| length.min(self.max_bytes as u64) as usize)
                .unwrap_or(0);
            let mut bytes = Vec::with_capacity(capacity);
            while let Some(chunk) = response.chunk().await.map_err(request_error)? {
                if bytes.len() + chunk.len() > self.max_bytes {
                    return Err(ArtworkError::TooLarge {
                        limit: self.max_bytes,
                    });
                }
                bytes.extend_from_slice(&chunk);
            }
            Ok(bytes)
        })
    }
}

fn request_error(error: reqwest::Error) -> ArtworkError {
    if error.is_timeout() {
        ArtworkError::Timeout
    } else {
        ArtworkError::Request {
            reason: error.to_string(),
        }
    }
}

struct CacheEntry {
    bytes: Arc<[u8]>,
    used_at: u64,
}

/// A byte-bounded LRU of artwork images: an entry larger than the whole budget is not kept,
/// and the least recently used entries leave first.
struct ArtworkCache {
    entries: HashMap<String, CacheEntry>,
    total_bytes: usize,
    max_bytes: usize,
    clock: u64,
}

impl ArtworkCache {
    fn new(max_bytes: usize) -> Self {
        Self {
            entries: HashMap::new(),
            total_bytes: 0,
            max_bytes,
            clock: 0,
        }
    }

    fn get(&mut self, key: &str) -> Option<Arc<[u8]>> {
        self.clock += 1;
        let entry = self.entries.get_mut(key)?;
        entry.used_at = self.clock;
        Some(entry.bytes.clone())
    }

    fn put(&mut self, key: String, bytes: Arc<[u8]>) {
        if bytes.len() > self.max_bytes {
            return;
        }
        if let Some(previous) = self.entries.remove(&key) {
            self.total_bytes -= previous.bytes.len();
        }
        self.clock += 1;
        self.total_bytes += bytes.len();
        self.entries.insert(
            key,
            CacheEntry {
                bytes,
                used_at: self.clock,
            },
        );
        while self.total_bytes > self.max_bytes {
            let Some(oldest) = self
                .entries
                .iter()
                .min_by_key(|(_, entry)| entry.used_at)
                .map(|(key, _)| key.clone())
            else {
                break;
            };
            if let Some(entry) = self.entries.remove(&oldest) {
                self.total_bytes -= entry.bytes.len();
            }
        }
    }
}

/// Fetches artwork bytes for the WebView: the AniLiberty CDN sends no CORS headers, so the
/// page cannot draw its own posters into a canvas and asks Rust for the pixels instead. Bytes
/// are cached by URL; the image is never decoded here.
pub struct ArtworkService {
    config: ArtworkConfig,
    source: Arc<dyn ArtworkSource>,
    cache: Mutex<ArtworkCache>,
}

impl ArtworkService {
    pub fn new(config: ArtworkConfig) -> Result<Self, ArtworkError> {
        let source = Arc::new(HttpArtworkSource::new(
            config.cdn_base.clone(),
            config.max_artwork_bytes,
        )?);
        Ok(Self::with_source(config, source))
    }

    pub fn from_env() -> Result<Self, ArtworkError> {
        Self::new(ArtworkConfig::from_env())
    }

    /// Builds the service over an explicit source; tests use it to observe fetches.
    pub fn with_source(config: ArtworkConfig, source: Arc<dyn ArtworkSource>) -> Self {
        let cache = ArtworkCache::new(config.max_cache_bytes);
        Self {
            config,
            source,
            cache: Mutex::new(cache),
        }
    }

    /// The validated bytes of one artwork URL, from the cache when this URL was read before.
    pub async fn bytes(&self, raw_url: &str) -> Result<Arc<[u8]>, ArtworkError> {
        let url = validate_artwork_url(&self.config.cdn_base, raw_url)?;
        let key = url.as_str().to_owned();
        if let Some(cached) = self.lock_cache().get(&key) {
            return Ok(cached);
        }
        let bytes = self.source.fetch(&url).await?;
        if bytes.len() > self.config.max_artwork_bytes {
            return Err(ArtworkError::TooLarge {
                limit: self.config.max_artwork_bytes,
            });
        }
        let bytes: Arc<[u8]> = Arc::from(bytes);
        self.lock_cache().put(key, bytes.clone());
        Ok(bytes)
    }

    fn lock_cache(&self) -> MutexGuard<'_, ArtworkCache> {
        self.cache
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }
}
