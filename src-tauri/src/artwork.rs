use std::path::{Path, PathBuf};
use std::time::Duration;

use serde::Deserialize;
use sha2::{Digest, Sha256};

const MAX_ARTWORK_BYTES: usize = 10 * 1024 * 1024;
const ITUNES_TIMEOUT: Duration = Duration::from_secs(6);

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
