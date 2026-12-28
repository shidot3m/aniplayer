use std::sync::{Arc, Mutex};

use aniplayer_lib::api::artwork::{
    validate_artwork_url, ArtworkConfig, ArtworkError, ArtworkService, ArtworkSource, BoxFuture,
};
use reqwest::Url;

const BASE: &str = "https://aniliberty.top";

#[derive(Default)]
struct FakeSource {
    calls: Mutex<Vec<String>>,
    payload: Vec<u8>,
}

impl FakeSource {
    fn with_payload(payload: Vec<u8>) -> Arc<Self> {
        Arc::new(Self {
            calls: Mutex::new(Vec::new()),
            payload,
        })
    }

    fn calls(&self) -> Vec<String> {
        self.calls.lock().unwrap().clone()
    }
}

impl ArtworkSource for FakeSource {
    fn fetch<'a>(&'a self, url: &'a Url) -> BoxFuture<'a, Result<Vec<u8>, ArtworkError>> {
        Box::pin(async move {
            self.calls.lock().unwrap().push(url.to_string());
            Ok(self.payload.clone())
        })
    }
}

fn base() -> Url {
    Url::parse(BASE).expect("the test CDN base parses")
}

fn service(
    source: &Arc<FakeSource>,
    max_cache_bytes: usize,
    max_artwork_bytes: usize,
) -> ArtworkService {
    ArtworkService::with_source(
        ArtworkConfig {
            cdn_base: base(),
            max_cache_bytes,
            max_artwork_bytes,
        },
        source.clone(),
    )
}

#[test]
fn the_default_cdn_base_is_the_canonical_host() {
    let config = ArtworkConfig::default();

    assert_eq!(config.cdn_base.host_str(), Some("www.aniliberty.top"));
}

#[test]
fn artwork_url_policy_accepts_only_https_under_the_cdn_base() {
    let base = base();
    let allowed = |url: &str| validate_artwork_url(&base, url).is_ok();

    assert!(allowed("https://aniliberty.top/posters/cover.jpg"));
    assert!(allowed("https://aniliberty.top"));

    // Scheme, host and port are compared, never a string suffix.
    assert!(!allowed("http://aniliberty.top/posters/cover.jpg"));
    assert!(!allowed(
        "https://aniliberty.top.evil.example/posters/cover.jpg"
    ));
    assert!(!allowed("https://evil.example/aniliberty.top/cover.jpg"));
    assert!(!allowed("https://aniliberty.top:8443/posters/cover.jpg"));
    assert!(!allowed(
        "https://user:secret@aniliberty.top/posters/cover.jpg"
    ));
    assert!(!allowed("not a url"));
}

#[tokio::test]
async fn a_foreign_url_is_refused_before_the_source_is_called() {
    let source = FakeSource::with_payload(vec![1, 2, 3]);
    let artwork = service(&source, 1024, 1024);

    let result = artwork.bytes("https://evil.example/cover.jpg").await;

    assert!(matches!(result, Err(ArtworkError::NotAllowed)));
    assert!(source.calls().is_empty());
}

#[tokio::test]
async fn artwork_bytes_are_cached_by_url() {
    let source = FakeSource::with_payload(vec![1, 2, 3]);
    let artwork = service(&source, 1024, 1024);

    let first = artwork
        .bytes("https://aniliberty.top/a.jpg")
        .await
        .expect("first fetch");
    let second = artwork
        .bytes("https://aniliberty.top/a.jpg")
        .await
        .expect("cached fetch");

    assert_eq!(&*first, &[1, 2, 3]);
    assert!(
        Arc::ptr_eq(&first, &second),
        "the cache returns the same buffer"
    );
    assert_eq!(source.calls().len(), 1);
}

#[tokio::test]
async fn the_cache_evicts_the_least_recently_used_entry() {
    // Three 8-byte entries fit two at a time; the touched entry survives the next insert.
    let source = FakeSource::with_payload(vec![0; 8]);
    let artwork = service(&source, 20, 1024);

    for url in ["a.jpg", "b.jpg", "a.jpg", "c.jpg", "a.jpg", "b.jpg"] {
        artwork
            .bytes(&format!("https://aniliberty.top/{url}"))
            .await
            .expect("fetch");
    }

    let calls = source.calls();
    assert_eq!(
        calls.len(),
        4,
        "a is served from the cache, b was evicted: {calls:?}"
    );
    assert!(calls[3].ends_with("/b.jpg"));
}

#[tokio::test]
async fn oversized_artwork_is_refused_and_not_cached() {
    let source = FakeSource::with_payload(vec![0; 65]);
    let artwork = service(&source, 1024, 64);

    for _ in 0..2 {
        let result = artwork.bytes("https://aniliberty.top/big.jpg").await;
        assert!(matches!(result, Err(ArtworkError::TooLarge { limit: 64 })));
    }

    assert_eq!(source.calls().len(), 2, "a refused image is not cached");
}

#[tokio::test]
async fn an_entry_larger_than_the_cache_is_not_kept() {
    let source = FakeSource::with_payload(vec![0; 20]);
    let artwork = service(&source, 10, 1024);

    artwork
        .bytes("https://aniliberty.top/a.jpg")
        .await
        .expect("fetch");
    artwork
        .bytes("https://aniliberty.top/a.jpg")
        .await
        .expect("fetch");

    assert_eq!(source.calls().len(), 2);
}

#[test]
fn the_error_serializes_as_a_typed_code_and_message() {
    let value = serde_json::to_value(ArtworkError::NotAllowed).expect("the error serializes");

    assert_eq!(
        value,
        serde_json::json!({
            "code": "not_allowed",
            "message": "artwork URL is outside the AniLiberty CDN",
        })
    );
}
