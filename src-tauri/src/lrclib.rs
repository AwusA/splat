use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::lyrics::{parse_lrc, ParsedLyrics};

const LRCLIB_USER_AGENT: &str = "LyricsVisualizer/0.1.0 (local desktop phase-0 client)";

#[derive(Debug, Clone)]
pub struct RequestGuard {
    counter: Arc<AtomicU64>,
}

impl Default for RequestGuard {
    fn default() -> Self {
        Self::new()
    }
}

impl RequestGuard {
    pub fn new() -> Self {
        Self {
            counter: Arc::new(AtomicU64::new(0)),
        }
    }

    pub fn next_id(&self) -> u64 {
        self.counter.fetch_add(1, Ordering::AcqRel) + 1
    }

    pub fn is_current(&self, id: u64) -> bool {
        self.counter.load(Ordering::Acquire) == id
    }
}

pub fn app_cache_root() -> PathBuf {
    let base = std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir);
    base.join("visualizer").join("cache")
}

pub fn cache_dir() -> PathBuf {
    app_cache_root().join("lyrics")
}

pub fn offsets_file_path() -> PathBuf {
    app_cache_root().join("offsets.json")
}

pub fn config_file_path() -> PathBuf {
    app_cache_root().join("config.json")
}

pub const DEFAULT_GLOBAL_OFFSET_MS: i64 = 1000;

fn default_global_offset_ms() -> i64 {
    DEFAULT_GLOBAL_OFFSET_MS
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct VisualizerConfig {
    #[serde(default = "default_global_offset_ms")]
    global_offset_ms: i64,
}

impl Default for VisualizerConfig {
    fn default() -> Self {
        Self {
            global_offset_ms: DEFAULT_GLOBAL_OFFSET_MS,
        }
    }
}

pub fn load_global_offset(path: &Path) -> i64 {
    let Ok(raw) = std::fs::read_to_string(path) else {
        return DEFAULT_GLOBAL_OFFSET_MS;
    };
    let Ok(cfg) = serde_json::from_str::<VisualizerConfig>(&raw) else {
        return DEFAULT_GLOBAL_OFFSET_MS;
    };
    cfg.global_offset_ms.clamp(-2000, 2000)
}

pub fn save_global_offset(path: &Path, offset_ms: i64) -> std::io::Result<()> {
    let cfg = VisualizerConfig {
        global_offset_ms: offset_ms.clamp(-2000, 2000),
    };
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let json = serde_json::to_string_pretty(&cfg)
        .map_err(|e| std::io::Error::new(std::io::ErrorKind::InvalidData, e))?;
    std::fs::write(path, json)
}

fn normalize_key_part(s: &str) -> String {
    s.trim().to_lowercase()
}

pub fn cache_key(artist: &str, title: &str, duration_secs: u64) -> String {
    let input = format!(
        "{}|{}|{}",
        normalize_key_part(artist),
        normalize_key_part(title),
        duration_secs
    );
    let mut hasher = Sha256::new();
    hasher.update(input.as_bytes());
    let digest = hasher.finalize();
    digest.iter().map(|b| format!("{b:02x}")).collect()
}

pub fn load_from_cache(
    dir: &Path,
    artist: &str,
    title: &str,
    duration_secs: u64,
) -> Option<(ParsedLyrics, bool)> {
    let path = dir.join(format!("{}.lrc", cache_key(artist, title, duration_secs)));
    let raw = std::fs::read_to_string(path).ok()?;
    let is_youtube = raw.lines().take(6).any(|line| {
        line.trim()
            .eq_ignore_ascii_case("[re:youtube-transcript]")
    });
    let parsed = parse_lrc(&raw);
    if parsed.lines.is_empty() {
        None
    } else {
        Some((parsed, is_youtube))
    }
}

pub fn save_to_cache(
    dir: &Path,
    artist: &str,
    title: &str,
    duration_secs: u64,
    raw_lrc: &str,
) -> std::io::Result<()> {
    std::fs::create_dir_all(dir)?;
    let path = dir.join(format!("{}.lrc", cache_key(artist, title, duration_secs)));
    std::fs::write(path, raw_lrc)
}

pub fn load_track_offset(path: &Path, key: &str) -> i64 {
    let Ok(raw) = std::fs::read_to_string(path) else {
        return 0;
    };
    let Ok(map) = serde_json::from_str::<HashMap<String, i64>>(&raw) else {
        return 0;
    };
    map.get(key).copied().unwrap_or(0).clamp(-2000, 2000)
}

pub fn save_track_offset(path: &Path, key: &str, offset_ms: i64) -> std::io::Result<()> {
    let mut map: HashMap<String, i64> = std::fs::read_to_string(path)
        .ok()
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .unwrap_or_default();
    map.insert(key.to_string(), offset_ms.clamp(-2000, 2000));
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let json = serde_json::to_string_pretty(&map)
        .map_err(|e| std::io::Error::new(std::io::ErrorKind::InvalidData, e))?;
    std::fs::write(path, json)
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LrclibRecord {
    pub duration: Option<f64>,
    pub synced_lyrics: Option<String>,
}

pub fn pick_closest_candidate(candidates: &[LrclibRecord], target_duration_secs: u64) -> Option<String> {
    candidates
        .iter()
        .filter_map(|rec| {
            let synced = rec.synced_lyrics.as_deref()?.trim();
            if synced.is_empty() {
                return None;
            }
            let diff = match rec.duration {
                Some(d) => (d - target_duration_secs as f64).abs(),
                None => f64::MAX / 2.0,
            };
            Some((diff, synced.to_string()))
        })
        .min_by(|a, b| a.0.total_cmp(&b.0))
        .map(|(_, s)| s)
}

pub fn build_http_client() -> reqwest::Client {
    reqwest::Client::builder()
        .user_agent(LRCLIB_USER_AGENT)
        .timeout(std::time::Duration::from_secs(10))
        .build()
        .unwrap_or_else(|_| reqwest::Client::new())
}

pub async fn fetch_lrclib(
    client: &reqwest::Client,
    artist: &str,
    title: &str,
    album: &str,
    duration_secs: u64,
) -> Option<String> {
    let artist = artist.trim();
    let title = title.trim();
    if title.is_empty() {
        return None;
    }

    // Primary exact lookup: /api/get
    let mut get_params = vec![("track_name", title.to_string())];
    if !artist.is_empty() {
        get_params.push(("artist_name", artist.to_string()));
    }
    if !album.trim().is_empty() {
        get_params.push(("album_name", album.trim().to_string()));
    }
    if duration_secs > 0 {
        get_params.push(("duration", duration_secs.to_string()));
    }

    if let Ok(resp) = client
        .get("https://lrclib.net/api/get")
        .query(&get_params)
        .send()
        .await
    {
        if resp.status().is_success() {
            if let Ok(record) = resp.json::<LrclibRecord>().await {
                if let Some(synced) = record.synced_lyrics {
                    let trimmed = synced.trim();
                    if !trimmed.is_empty() {
                        return Some(trimmed.to_string());
                    }
                }
            }
        }
    }

    // Fallback search: /api/search, picking closest duration
    let mut search_params = vec![("track_name", title.to_string())];
    if !artist.is_empty() {
        search_params.push(("artist_name", artist.to_string()));
    }

    let resp = client
        .get("https://lrclib.net/api/search")
        .query(&search_params)
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let records = resp.json::<Vec<LrclibRecord>>().await.ok()?;
    pick_closest_candidate(&records, duration_secs)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cache_key_separates_by_duration_and_normalizes_case() {
        let a = cache_key("  Test Artist ", "Track One", 180);
        let b = cache_key("test artist", "track one", 180);
        let c = cache_key("test artist", "track one", 210);
        assert_eq!(a, b);
        assert_ne!(a, c);
    }

    #[test]
    fn cache_roundtrip_and_offset_persistence() {
        let dir = std::env::temp_dir().join(format!(
            "lyrics_vis_test_{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let lrc = "[00:00.00] <00:00.00> Hello <00:00.50> world <00:01.00>\n";
        save_to_cache(&dir, "Artist", "Title", 120, lrc).unwrap();
        let (loaded, is_yt) = load_from_cache(&dir, "Artist", "Title", 120).unwrap();
        assert!(!is_yt);
        assert_eq!(loaded.lines.len(), 1);
        assert_eq!(loaded.lines[0].word_source, crate::models::WordSource::Exact);

        let offsets_path = dir.join("offsets.json");
        let key = cache_key("Artist", "Title", 120);
        assert_eq!(load_track_offset(&offsets_path, &key), 0);
        save_track_offset(&offsets_path, &key, 150).unwrap();
        assert_eq!(load_track_offset(&offsets_path, &key), 150);

        let config_path = dir.join("config.json");
        assert_eq!(load_global_offset(&config_path), DEFAULT_GLOBAL_OFFSET_MS);
        save_global_offset(&config_path, -350).unwrap();
        assert_eq!(load_global_offset(&config_path), -350);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn request_guard_is_monotonic() {
        let guard = RequestGuard::new();
        let r1 = guard.next_id();
        assert!(guard.is_current(r1));
        let r2 = guard.next_id();
        assert!(r2 > r1);
        assert!(!guard.is_current(r1));
        assert!(guard.is_current(r2));
    }

    #[test]
    fn pick_closest_candidate_prefers_synced_and_closest_duration() {
        let candidates = vec![
            LrclibRecord {
                duration: Some(200.0),
                synced_lyrics: None,
            },
            LrclibRecord {
                duration: Some(250.0),
                synced_lyrics: Some("[00:00.00] Far".to_string()),
            },
            LrclibRecord {
                duration: Some(198.5),
                synced_lyrics: Some("[00:00.00] Close".to_string()),
            },
        ];
        assert_eq!(
            pick_closest_candidate(&candidates, 200),
            Some("[00:00.00] Close".to_string())
        );
    }
}
