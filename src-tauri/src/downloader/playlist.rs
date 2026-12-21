use reqwest::Url;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LocalResource {
    pub file_name: String,
    pub url: String,
}

/// A downloaded HLS stream: media segments, initialization/key resources, and the
/// playlist that points at all of them once they are on disk.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LocalPlaylist {
    pub segment_urls: Vec<String>,
    pub resources: Vec<LocalResource>,
    pub manifest: String,
}

pub fn segment_file_name(index: usize) -> String {
    format!("segment-{index:05}.ts")
}

fn localize_uri_attribute(
    line: &str,
    base: &Url,
    file_name: String,
) -> Result<(String, LocalResource), String> {
    let start = line
        .find("URI=\"")
        .map(|index| index + 5)
        .ok_or_else(|| format!("HLS tag has no quoted URI: {line}"))?;
    let relative_end = line[start..]
        .find('"')
        .ok_or_else(|| format!("HLS tag has an unterminated URI: {line}"))?;
    let end = start + relative_end;
    let resolved = base
        .join(&line[start..end])
        .map_err(|e| format!("Invalid HLS resource URI: {e}"))?;
    let rewritten = format!("{}{file_name}{}", &line[..start], &line[end..]);
    Ok((
        rewritten,
        LocalResource {
            file_name,
            url: resolved.to_string(),
        },
    ))
}

/// Turns a remote media playlist into a self-contained one whose media and key/map
/// URIs are local file names. The player reads the result directly, without the network.
pub fn prepare_local_playlist(
    playlist_text: &str,
    playlist_url: &str,
) -> Result<LocalPlaylist, String> {
    let base = Url::parse(playlist_url).map_err(|e| format!("Invalid HLS playlist URL: {e}"))?;

    let mut manifest_lines: Vec<String> = Vec::new();
    let mut segment_urls: Vec<String> = Vec::new();
    let mut resources: Vec<LocalResource> = Vec::new();
    let mut map_count = 0usize;
    let mut key_count = 0usize;
    let mut has_endlist = false;

    for line in playlist_text.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        if trimmed.starts_with('#') {
            if trimmed.starts_with("#EXT-X-STREAM-INF") {
                return Err(
                    "HLS master playlists are not supported; download a Quality stream instead"
                        .to_string(),
                );
            }
            if trimmed.starts_with("#EXT-X-BYTERANGE") {
                return Err(
                    "HLS byte-range playlists cannot be stored offline; download each segment as a file instead"
                        .to_string(),
                );
            }
            let resource_name = if trimmed.starts_with("#EXT-X-MAP:") {
                let name = format!("init-{map_count:05}.mp4");
                map_count += 1;
                Some(name)
            } else if trimmed.starts_with("#EXT-X-KEY:") && !trimmed.contains("METHOD=NONE") {
                let name = format!("key-{key_count:05}.key");
                key_count += 1;
                Some(name)
            } else {
                None
            };
            if let Some(file_name) = resource_name {
                let (rewritten, resource) = localize_uri_attribute(trimmed, &base, file_name)?;
                manifest_lines.push(rewritten);
                resources.push(resource);
            } else {
                manifest_lines.push(trimmed.to_string());
            }
            if trimmed.starts_with("#EXT-X-ENDLIST") {
                has_endlist = true;
            }
            continue;
        }

        let resolved = base
            .join(trimmed)
            .map_err(|e| format!("Invalid segment URI `{trimmed}`: {e}"))?;
        manifest_lines.push(segment_file_name(segment_urls.len()));
        segment_urls.push(resolved.to_string());
    }

    if segment_urls.is_empty() {
        return Err("No media segments found in m3u8 playlist".to_string());
    }
    if !manifest_lines
        .first()
        .is_some_and(|line| line.starts_with("#EXTM3U"))
    {
        manifest_lines.insert(0, "#EXTM3U".to_string());
    }
    if !has_endlist {
        manifest_lines.push("#EXT-X-ENDLIST".to_string());
    }

    let mut manifest = manifest_lines.join("\n");
    manifest.push('\n');

    Ok(LocalPlaylist {
        segment_urls,
        resources,
        manifest,
    })
}
