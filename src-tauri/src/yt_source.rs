use std::process::Command;
use std::time::Instant;

use serde::{Deserialize, Serialize};
use serde_json::Value;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct YtTrackItem {
    pub video_id: String,
    pub url: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub duration_ms: i64,
    pub thumbnail_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct YtQueueResult {
    pub playlist_title: Option<String>,
    pub tracks: Vec<YtTrackItem>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YtLoadedTrack {
    pub audio_url: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub duration_ms: i64,
    pub lyric_lines: usize,
    pub lyric_source: String,
}

#[derive(Debug, Clone)]
pub struct YtPlaybackState {
    pub time_ms: i64,
    pub is_playing: bool,
    pub title: String,
    pub artist: String,
    pub updated_at: Instant,
}

impl Default for YtPlaybackState {
    fn default() -> Self {
        Self {
            time_ms: 0,
            is_playing: false,
            title: String::new(),
            artist: String::new(),
            updated_at: Instant::now(),
        }
    }
}

impl YtPlaybackState {
    pub fn now_ms(&self, now: Instant) -> i64 {
        if !self.is_playing {
            return self.time_ms.max(0);
        }
        let elapsed = now.saturating_duration_since(self.updated_at).as_millis() as i64;
        (self.time_ms + elapsed.min(2_000)).max(0)
    }
}

fn new_ytdlp_command() -> Command {
    let mut cmd = Command::new("yt-dlp");
    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

fn strip_title_noise(raw: &str) -> String {
    let mut s = raw.trim().to_string();
    let suffixes = [
        "(Official Video)",
        "(Official Music Video)",
        "(Official Audio)",
        "(Official Lyric Video)",
        "(Lyrics)",
        "(Lyric Video)",
        "(Audio)",
        "(Visualizer)",
        "(Explicit)",
        "(Clean)",
        "[Official Video]",
        "[Official Music Video]",
        "[Official Audio]",
        "[Official Lyric Video]",
        "[Lyrics]",
        "[Lyric Video]",
        "[Audio]",
        "[Visualizer]",
        "[Explicit]",
        "[Clean]",
    ];
    for suf in suffixes {
        if let Some(pos) = s.to_lowercase().find(&suf.to_lowercase()) {
            let before = s[..pos].trim_end();
            let after = s[pos + suf.len()..].trim_start();
            s = if after.is_empty() {
                before.to_string()
            } else {
                format!("{before} {after}")
            };
        }
    }
    s.trim().to_string()
}

fn clean_channel_name(raw: &str) -> String {
    let trimmed = raw.trim();
    if let Some(stripped) = trimmed.strip_suffix(" - Topic") {
        stripped.trim().to_string()
    } else if let Some(stripped) = trimmed.strip_suffix(" – Topic") {
        stripped.trim().to_string()
    } else {
        trimmed.to_string()
    }
}

fn extract_best_thumbnail(obj: &Value, video_id: &str) -> Option<String> {
    if let Some(url) = obj.get("thumbnail").and_then(Value::as_str) {
        if url.starts_with("http") {
            return Some(url.to_string());
        }
    }
    if let Some(thumbs) = obj.get("thumbnails").and_then(Value::as_array) {
        if let Some(best) = thumbs.iter().rev().find_map(|t| {
            let u = t.get("url").and_then(Value::as_str)?;
            if u.starts_with("http") {
                Some(u.to_string())
            } else {
                None
            }
        }) {
            return Some(best);
        }
    }
    if !video_id.is_empty() {
        return Some(format!("https://i.ytimg.com/vi/{video_id}/hqdefault.jpg"));
    }
    None
}

fn map_entry_to_track(obj: &Value, fallback_album: &str) -> Option<YtTrackItem> {
    let video_id = obj
        .get("id")
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .or_else(|| {
            let raw_url = obj.get("url").and_then(Value::as_str)?;
            if raw_url.len() == 11
                && raw_url
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
            {
                Some(raw_url.to_string())
            } else {
                None
            }
        })?;

    let raw_title = obj.get("title").and_then(Value::as_str).unwrap_or("").trim();
    if raw_title == "[Deleted video]" || raw_title == "[Private video]" {
        return None;
    }

    let explicit_track = obj
        .get("track")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty());
    let explicit_artist = obj
        .get("artist")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .or_else(|| {
            obj.get("artists")
                .and_then(Value::as_array)
                .and_then(|arr| arr.first())
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|s| !s.is_empty())
        });
    let uploader = obj
        .get("uploader")
        .or_else(|| obj.get("channel"))
        .and_then(Value::as_str)
        .map(clean_channel_name)
        .filter(|s| !s.is_empty());

    let (title, artist) = if let (Some(t), Some(a)) = (explicit_track, explicit_artist) {
        (strip_title_noise(t), clean_channel_name(a))
    } else if let Some((lhs, rhs)) = raw_title.split_once(" - ") {
        let a = explicit_artist
            .map(clean_channel_name)
            .unwrap_or_else(|| clean_channel_name(lhs));
        (strip_title_noise(rhs), a)
    } else {
        let t = explicit_track.unwrap_or(raw_title);
        let a = explicit_artist
            .map(clean_channel_name)
            .or(uploader)
            .unwrap_or_default();
        (strip_title_noise(t), a)
    };

    let album = obj
        .get("album")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(fallback_album)
        .to_string();

    let duration_secs = obj
        .get("duration")
        .and_then(Value::as_f64)
        .filter(|d| d.is_finite() && *d > 0.0)
        .unwrap_or(0.0);
    let duration_ms = (duration_secs * 1000.0).round() as i64;
    let thumbnail_url = extract_best_thumbnail(obj, &video_id);
    let url = format!("https://www.youtube.com/watch?v={video_id}");

    Some(YtTrackItem {
        video_id,
        url,
        title: if title.is_empty() {
            "Untitled".to_string()
        } else {
            title
        },
        artist,
        album,
        duration_ms,
        thumbnail_url,
    })
}

pub fn resolve_youtube_url(url: &str) -> Result<YtQueueResult, String> {
    let trimmed = url.trim();
    if trimmed.is_empty() || (!trimmed.starts_with("http://") && !trimmed.starts_with("https://")) {
        return Err("Paste a valid http(s) YouTube or YT Music URL.".to_string());
    }

    let output = new_ytdlp_command()
        .args([
            "--flat-playlist",
            "--dump-single-json",
            "--no-warnings",
            trimmed,
        ])
        .output()
        .map_err(|e| {
            if e.kind() == std::io::ErrorKind::NotFound {
                "yt-dlp not found on PATH. Install with: winget install yt-dlp.yt-dlp".to_string()
            } else {
                format!("Failed to run yt-dlp: {e}")
            }
        })?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        let msg = stderr
            .lines()
            .rev()
            .find(|l| !l.trim().is_empty())
            .unwrap_or("yt-dlp failed to resolve URL");
        return Err(msg.trim().to_string());
    }

    let parsed: Value = serde_json::from_slice(&output.stdout)
        .map_err(|e| format!("Failed to parse yt-dlp metadata: {e}"))?;

    if let Some(entries) = parsed.get("entries").and_then(Value::as_array) {
        let playlist_title = parsed
            .get("title")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string);
        let fallback_album = playlist_title
            .as_deref()
            .map(|s| s.strip_prefix("Album - ").unwrap_or(s).trim())
            .unwrap_or("");
        let tracks: Vec<YtTrackItem> = entries
            .iter()
            .filter_map(|e| map_entry_to_track(e, fallback_album))
            .collect();
        if tracks.is_empty() {
            return Err("No playable tracks found at that URL.".to_string());
        }
        return Ok(YtQueueResult {
            playlist_title,
            tracks,
        });
    }

    let single = map_entry_to_track(&parsed, "")
        .ok_or_else(|| "Could not extract track metadata from URL.".to_string())?;
    Ok(YtQueueResult {
        playlist_title: None,
        tracks: vec![single],
    })
}

pub fn resolve_audio_stream_url(video_id: &str) -> Result<String, String> {
    let clean = video_id.trim();
    if clean.is_empty()
        || clean.len() > 24
        || !clean
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        return Err("Invalid YouTube video ID.".to_string());
    }
    let watch_url = format!("https://www.youtube.com/watch?v={clean}");

    let output = new_ytdlp_command()
        .args([
            "-f",
            "bestaudio[ext=m4a]/bestaudio[ext=webm]/bestaudio",
            "-g",
            "--no-playlist",
            "--no-warnings",
            &watch_url,
        ])
        .output()
        .map_err(|e| {
            if e.kind() == std::io::ErrorKind::NotFound {
                "yt-dlp not found on PATH. Install with: winget install yt-dlp.yt-dlp".to_string()
            } else {
                format!("Failed to run yt-dlp: {e}")
            }
        })?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        let msg = stderr
            .lines()
            .rev()
            .find(|l| !l.trim().is_empty())
            .unwrap_or("yt-dlp failed to get audio stream");
        return Err(msg.trim().to_string());
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    stdout
        .lines()
        .map(str::trim)
        .find(|l| l.starts_with("http://") || l.starts_with("https://"))
        .map(str::to_string)
        .ok_or_else(|| "yt-dlp returned no audio stream URL.".to_string())
}
