use std::path::{Path, PathBuf};
use std::time::Duration;

use base64::Engine as _;
use serde::Deserialize;
use serde_json::Value;
use sha2::{Digest, Sha256};

const MAX_ARTWORK_BYTES: usize = 10 * 1024 * 1024;
const MAX_ARTIST_PHOTO_BYTES: usize = 4 * 1024 * 1024;
const ITUNES_TIMEOUT: Duration = Duration::from_secs(6);
const ARTIST_PHOTO_USER_AGENT: &str = "Splat/0.3.2 (https://github.com/splat-lyrics)";

pub fn artwork_cache_dir() -> PathBuf {
    crate::lrclib::app_cache_root().join("artwork")
}

fn is_noise_suffix(inner: &str) -> bool {
    let lower = inner.trim().to_lowercase();
    const EXACT_OR_PREFIX: &[&str] = &[
        "single",
        "feat.",
        "feat ",
        "ft.",
        "ft ",
        "featuring ",
        "official",
        "lyric",
        "lyrics",
        "remaster",
        "deluxe",
        "explicit",
        "radio edit",
        "clean",
        "bonus",
        "version",
        "edit",
        "slowed",
        "reverb",
        "sped up",
        "speed up",
    ];
    EXACT_OR_PREFIX
        .iter()
        .any(|marker| lower == *marker || lower.starts_with(marker))
}

fn is_dash_noise_suffix(suffix: &str) -> bool {
    let lower = suffix.trim().to_lowercase();
    const EXACT_OR_PREFIX: &[&str] = &[
        "single",
        "remaster",
        "deluxe",
        "feat.",
        "feat ",
        "ft.",
        "ft ",
        "featuring",
        "radio edit",
        "official",
        "slowed",
        "reverb",
        "sped up",
        "speed up",
    ];
    EXACT_OR_PREFIX
        .iter()
        .any(|marker| lower == *marker || lower.starts_with(marker))
}

fn collapse_whitespace(s: &str) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Strips trailing single/feat/video/remaster noise suffixes so iTunes queries and cache keys
/// match consistently across players and singles.
pub fn normalize_metadata_title(raw: &str) -> String {
    let mut s = raw.trim().to_string();

    loop {
        let mut changed = false;

        // Strip trailing parenthetical `(...)` or bracketed `[...]` suffixes.
        for (open, close) in [('(', ')'), ('[', ']')] {
            if s.ends_with(close) {
                if let Some(open_idx) = s.rfind(open) {
                    let inner = &s[open_idx + 1..s.len() - 1];
                    if is_noise_suffix(inner) {
                        s = s[..open_idx].trim_end().to_string();
                        changed = true;
                        break;
                    }
                }
            }
        }
        if changed {
            continue;
        }

        // Strip trailing dash suffixes (` - ...`, ` – ...`, ` — ...`).
        for sep in [" - ", " \u{2013} ", " \u{2014} "] {
            if let Some(idx) = s.rfind(sep) {
                let tail = &s[idx + sep.len()..];
                if is_dash_noise_suffix(tail) {
                    s = s[..idx].trim_end().to_string();
                    changed = true;
                    break;
                }
            }
        }

        if !changed {
            break;
        }
    }

    collapse_whitespace(&s)
}

pub fn artwork_cache_key(artist: &str, title: &str, album: &str) -> String {
    let norm_artist = collapse_whitespace(&artist.trim().to_lowercase());
    let norm_title = normalize_metadata_title(title).to_lowercase();
    let mut norm_album = normalize_metadata_title(album).to_lowercase();
    if norm_album == norm_title {
        norm_album.clear();
    }
    let input = format!("{norm_artist}|{norm_title}|{norm_album}");
    let mut hasher = Sha256::new();
    hasher.update(input.as_bytes());
    let digest = hasher.finalize();
    digest.iter().map(|b| format!("{b:02x}")).collect()
}

pub fn load_artwork_from_cache(
    dir: &Path,
    artist: &str,
    title: &str,
    album: &str,
) -> Option<Vec<u8>> {
    let path = dir.join(format!("{}.img", artwork_cache_key(artist, title, album)));
    let bytes = std::fs::read(path).ok()?;
    if bytes.is_empty() || bytes.len() > MAX_ARTWORK_BYTES {
        return None;
    }
    Some(bytes)
}

pub fn save_artwork_to_cache(
    dir: &Path,
    artist: &str,
    title: &str,
    album: &str,
    bytes: &[u8],
) -> std::io::Result<()> {
    if bytes.is_empty() || bytes.len() > MAX_ARTWORK_BYTES {
        return Ok(());
    }
    std::fs::create_dir_all(dir)?;
    let path = dir.join(format!("{}.img", artwork_cache_key(artist, title, album)));
    std::fs::write(path, bytes)
}

#[derive(Debug, Deserialize)]
struct ItunesSearchResponse {
    #[serde(default)]
    results: Vec<ItunesResult>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ItunesResult {
    #[serde(default)]
    artist_name: String,
    #[serde(default)]
    track_name: String,
    #[serde(default)]
    collection_name: String,
    #[serde(default)]
    artwork_url100: String,
}

fn token_overlap_score(expected: &str, candidate: &str) -> i32 {
    let exp = expected.trim().to_lowercase();
    let cand = candidate.trim().to_lowercase();
    if exp.is_empty() || cand.is_empty() {
        return 0;
    }
    if cand == exp {
        return 100;
    }
    if cand.contains(&exp) || exp.contains(&cand) {
        return 60;
    }
    let exp_tokens: Vec<&str> = exp
        .split(|c: char| !c.is_alphanumeric())
        .filter(|t| t.len() >= 2)
        .collect();
    if exp_tokens.is_empty() {
        return 0;
    }
    let hits = exp_tokens.iter().filter(|t| cand.contains(**t)).count() as i32;
    (hits * 40) / exp_tokens.len() as i32
}

async fn query_itunes(
    client: &reqwest::Client,
    term: &str,
    entity: &str,
    expected_artist: &str,
    expected_name: &str,
) -> Option<String> {
    let resp = client
        .get("https://itunes.apple.com/search")
        .timeout(ITUNES_TIMEOUT)
        .query(&[
            ("term", term),
            ("media", "music"),
            ("entity", entity),
            ("limit", "5"),
        ])
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let parsed: ItunesSearchResponse = resp.json().await.ok()?;
    let best = parsed
        .results
        .into_iter()
        .filter(|r| !r.artwork_url100.trim().is_empty())
        .max_by_key(|r| {
            let name_field = if entity == "album" {
                &r.collection_name
            } else {
                &r.track_name
            };
            let artist_score = token_overlap_score(expected_artist, &r.artist_name);
            let name_score = token_overlap_score(expected_name, name_field);
            let collection_bonus = if entity == "song" {
                token_overlap_score(expected_name, &r.collection_name) / 4
            } else {
                0
            };
            artist_score * 2 + name_score * 2 + collection_bonus
        })?;

    let url = best.artwork_url100.trim().replace("100x100bb", "300x300bb");
    Some(url)
}

/// Fetches album art from iTunes Search API. Tries `entity=album` first when `album` is present
/// and differs from `title`; otherwise (or on album miss) falls back to `entity=song` for singles.
pub async fn fetch_artwork_fallback(
    client: &reqwest::Client,
    artist: &str,
    title: &str,
    album: &str,
) -> Option<Vec<u8>> {
    let norm_artist = artist.trim();
    let norm_title = normalize_metadata_title(title);
    let norm_album = normalize_metadata_title(album);

    if norm_artist.is_empty() && norm_title.is_empty() {
        return None;
    }

    let mut url: Option<String> = None;

    if !norm_album.is_empty() && norm_album.to_lowercase() != norm_title.to_lowercase() {
        let term = collapse_whitespace(&format!("{norm_artist} {norm_album}"));
        url = query_itunes(client, &term, "album", norm_artist, &norm_album).await;
    }

    if url.is_none() && !norm_title.is_empty() {
        let term = collapse_whitespace(&format!("{norm_artist} {norm_title}"));
        url = query_itunes(client, &term, "song", norm_artist, &norm_title).await;
    }

    let artwork_url = url?;
    let resp = client
        .get(&artwork_url)
        .timeout(ITUNES_TIMEOUT)
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let bytes = resp.bytes().await.ok()?;
    if bytes.is_empty() || bytes.len() > MAX_ARTWORK_BYTES {
        return None;
    }
    Some(bytes.to_vec())
}

fn normalize_artist_key(raw: &str) -> String {
    normalize_metadata_title(raw)
        .to_lowercase()
        .chars()
        .map(|c| if c.is_alphanumeric() { c } else { ' ' })
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn encode_wiki_title(raw: &str) -> String {
    let mut out = String::new();
    for b in raw.trim().replace(' ', "_").bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char);
            }
            _ => {
                out.push_str(&format!("%{b:02X}"));
            }
        }
    }
    out
}

async fn download_as_data_url(client: &reqwest::Client, url: &str) -> Option<String> {
    let resp = client.get(url).timeout(ITUNES_TIMEOUT).send().await.ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let mime = resp
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .and_then(|ct| ct.split(';').next())
        .map(str::trim)
        .filter(|m| m.starts_with("image/"))
        .unwrap_or("image/jpeg")
        .to_string();
    let bytes = resp.bytes().await.ok()?;
    if bytes.is_empty() || bytes.len() > MAX_ARTIST_PHOTO_BYTES {
        return None;
    }
    let b64 = base64::engine::general_purpose::STANDARD.encode(&bytes);
    Some(format!("data:{mime};base64,{b64}"))
}

async fn fetch_deezer_artist_photo(client: &reqwest::Client, norm_artist: &str) -> Option<String> {
    let target_key = normalize_artist_key(norm_artist);
    if target_key.is_empty() {
        return None;
    }
    let resp = client
        .get("https://api.deezer.com/search/artist")
        .query(&[("q", norm_artist), ("limit", "5")])
        .timeout(ITUNES_TIMEOUT)
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let json: Value = resp.json().await.ok()?;
    let data = json.get("data")?.as_array()?;
    for entry in data {
        let name = entry.get("name").and_then(Value::as_str).unwrap_or_default();
        if normalize_artist_key(name) != target_key {
            continue;
        }
        let pic_url = entry
            .get("picture_big")
            .or_else(|| entry.get("picture_xl"))
            .and_then(Value::as_str)
            .filter(|u| u.starts_with("http") && !u.contains("/images/artist//"))?;
        if let Some(data_url) = download_as_data_url(client, pic_url).await {
            return Some(data_url);
        }
    }
    None
}

fn looks_like_music_summary(text: &str) -> bool {
    let lower = text.to_lowercase();
    const KEYWORDS: &[&str] = &[
        "singer",
        "rapper",
        "band",
        "musician",
        "dj",
        "producer",
        "duo",
        "group",
        "composer",
        "songwriter",
        "record",
    ];
    KEYWORDS.iter().any(|k| lower.contains(k))
}

async fn fetch_wikipedia_artist_photo(
    client: &reqwest::Client,
    norm_artist: &str,
) -> Option<String> {
    let target_key = normalize_artist_key(norm_artist);
    if target_key.is_empty() {
        return None;
    }
    let encoded = encode_wiki_title(norm_artist);
    let url = format!("https://en.wikipedia.org/api/rest_v1/page/summary/{encoded}");
    let resp = client.get(&url).timeout(ITUNES_TIMEOUT).send().await.ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let json: Value = resp.json().await.ok()?;
    let title = json
        .get("title")
        .and_then(Value::as_str)
        .unwrap_or_default();
    if normalize_artist_key(title) != target_key {
        return None;
    }
    let description = json
        .get("description")
        .and_then(Value::as_str)
        .unwrap_or_default();
    let extract = json
        .get("extract")
        .and_then(Value::as_str)
        .unwrap_or_default();
    if !looks_like_music_summary(description) && !looks_like_music_summary(extract) {
        return None;
    }
    let img_url = json
        .get("thumbnail")
        .and_then(|t| t.get("source"))
        .and_then(Value::as_str)
        .or_else(|| {
            json.get("originalimage")
                .and_then(|t| t.get("source"))
                .and_then(Value::as_str)
        })
        .filter(|u| u.starts_with("http"))?;
    download_as_data_url(client, img_url).await
}

/// Fetches a single verified artist photo (Deezer primary, Wikipedia REST summary fallback)
/// and returns it as a CORS-safe base64 data URL. Fails quietly on errors/timeouts.
pub async fn fetch_artist_photo(artist: String) -> Option<String> {
    let norm_artist = normalize_metadata_title(&artist);
    if norm_artist.is_empty() {
        return None;
    }

    let client = reqwest::Client::builder()
        .user_agent(ARTIST_PHOTO_USER_AGENT)
        .timeout(ITUNES_TIMEOUT)
        .build()
        .ok()?;

    if let Some(url) = fetch_deezer_artist_photo(&client, &norm_artist).await {
        return Some(url);
    }

    fetch_wikipedia_artist_photo(&client, &norm_artist).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_single_feat_and_remaster_suffixes() {
        assert_eq!(normalize_metadata_title("Song Name - Single"), "Song Name");
        assert_eq!(
            normalize_metadata_title("Song (feat. Guest) [Official Video]"),
            "Song"
        );
        assert_eq!(
            normalize_metadata_title("Track (Remastered 2023)"),
            "Track"
        );
        assert_eq!(
            normalize_metadata_title("Album (Deluxe Edition)"),
            "Album"
        );
        assert_eq!(
            normalize_metadata_title("Title (Single)"),
            "Title"
        );
        assert_eq!(
            normalize_metadata_title("Song Name (ft. Other) [Lyrics]"),
            "Song Name"
        );
    }

    #[test]
    fn cache_key_matches_blank_and_same_title_singles() {
        let k_blank = artwork_cache_key("Artist Name", "Title", "");
        let k_same = artwork_cache_key("Artist Name", "Title - Single", "Title (Single)");
        assert_eq!(k_blank, k_same);

        let k_album = artwork_cache_key("Artist Name", "Title", "Different Album");
        assert_ne!(k_blank, k_album);
    }

    #[test]
    fn cache_roundtrip_stores_only_non_empty_bytes() {
        let tmp = std::env::temp_dir().join(format!(
            "splat-artwork-test-{}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&tmp);

        save_artwork_to_cache(&tmp, "Artist", "Empty", "", &[]).unwrap();
        assert!(load_artwork_from_cache(&tmp, "Artist", "Empty", "").is_none());

        let payload = b"fake-jpeg-bytes";
        save_artwork_to_cache(&tmp, "Artist", "Track - Single", "Track (Single)", payload)
            .unwrap();
        let loaded = load_artwork_from_cache(&tmp, "Artist", "Track", "").unwrap();
        assert_eq!(loaded, payload);

        let _ = std::fs::remove_dir_all(&tmp);
    }
}
