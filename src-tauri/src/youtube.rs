use std::collections::HashSet;

use serde_json::{json, Value};

const SEARCH_URL: &str = "https://www.youtube.com/youtubei/v1/search?prettyPrint=false";
const PLAYER_URL: &str = "https://www.youtube.com/youtubei/v1/player?prettyPrint=false";

#[derive(Debug, Clone, PartialEq, Eq)]
struct VideoCandidate {
    video_id: String,
    title: String,
    channel: String,
    length_secs: Option<u64>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct TimedWord {
    text: String,
    start_ms: i64,
    end_ms: i64,
    has_word_offset: bool,
}

pub fn parse_duration_text(text: &str) -> Option<u64> {
    let clean = text.trim();
    if clean.is_empty() {
        return None;
    }
    let parts: Vec<&str> = clean.split(':').collect();
    match parts.len() {
        2 => {
            let m: u64 = parts[0].trim().parse().ok()?;
            let s: u64 = parts[1].trim().parse().ok()?;
            Some(m * 60 + s)
        }
        3 => {
            let h: u64 = parts[0].trim().parse().ok()?;
            let m: u64 = parts[1].trim().parse().ok()?;
            let s: u64 = parts[2].trim().parse().ok()?;
            Some(h * 3600 + m * 60 + s)
        }
        _ => None,
    }
}

fn tokenize_lower(s: &str) -> HashSet<String> {
    s.to_lowercase()
        .split(|c: char| !c.is_alphanumeric())
        .filter(|tok| tok.len() >= 2)
        .map(|tok| tok.to_string())
        .collect()
}

fn score_candidate(
    cand: &VideoCandidate,
    target_title: &str,
    target_artist: &str,
    duration_secs: u64,
) -> f64 {
    let q_title = tokenize_lower(target_title);
    let c_title = tokenize_lower(&cand.title);
    let title_score = if q_title.is_empty() {
        0.0
    } else {
        let hits = q_title.iter().filter(|t| c_title.contains(*t)).count();
        hits as f64 / q_title.len() as f64
    };

    let q_artist = tokenize_lower(target_artist);
    let c_artist = tokenize_lower(&format!("{} {}", cand.channel, cand.title));
    let artist_score = if q_artist.is_empty() {
        0.35
    } else {
        let hits = q_artist.iter().filter(|t| c_artist.contains(*t)).count();
        hits as f64 / q_artist.len() as f64
    };

    let dur_bonus = match (duration_secs > 0, cand.length_secs) {
        (true, Some(len)) => {
            let diff = len.abs_diff(duration_secs);
            if diff <= 3 {
                0.65
            } else if diff <= 10 {
                0.45
            } else if diff <= 30 {
                0.15
            } else if diff <= 90 {
                -0.25
            } else {
                -0.65
            }
        }
        _ => 0.0,
    };

    let dur_close = duration_secs > 0
        && cand
            .length_secs
            .map(|l| l.abs_diff(duration_secs) <= 15)
            .unwrap_or(false);
    // Boost when channel and duration both match closely (handles YouTube A/B-tested titles)
    let ab_synergy = if artist_score >= 0.85 && dur_close {
        0.35
    } else {
        0.0
    };

    title_score * 1.4 + artist_score * 0.55 + dur_bonus + ab_synergy
}

fn extract_runs_text(val: &Value) -> String {
    if let Some(s) = val.get("simpleText").and_then(Value::as_str) {
        return s.to_string();
    }
    if let Some(runs) = val.get("runs").and_then(Value::as_array) {
        return runs
            .iter()
            .filter_map(|r| r.get("text").and_then(Value::as_str))
            .collect::<Vec<_>>()
            .join("");
    }
    String::new()
}

fn collect_video_renderers(val: &Value, out: &mut Vec<VideoCandidate>) {
    match val {
        Value::Object(map) => {
            if let Some(vr) = map.get("videoRenderer") {
                if let Some(id) = vr.get("videoId").and_then(Value::as_str) {
                    let title = vr.get("title").map(extract_runs_text).unwrap_or_default();
                    let channel = vr
                        .get("ownerText")
                        .or_else(|| vr.get("longBylineText"))
                        .map(extract_runs_text)
                        .unwrap_or_default();
                    let len_text = vr
                        .get("lengthText")
                        .map(extract_runs_text)
                        .unwrap_or_default();
                    let length_secs = parse_duration_text(&len_text);
                    if !id.is_empty() && !title.is_empty() {
                        out.push(VideoCandidate {
                            video_id: id.to_string(),
                            title,
                            channel,
                            length_secs,
                        });
                    }
                }
            }
            for v in map.values() {
                if out.len() >= 15 {
                    break;
                }
                collect_video_renderers(v, out);
            }
        }
        Value::Array(arr) => {
            for item in arr {
                if out.len() >= 15 {
                    break;
                }
                collect_video_renderers(item, out);
            }
        }
        _ => {}
    }
}

fn pick_best_candidate(
    candidates: &[VideoCandidate],
    target_title: &str,
    target_artist: &str,
    duration_secs: u64,
) -> Option<(VideoCandidate, f64)> {
    let mut best: Option<(&VideoCandidate, f64)> = None;
    for cand in candidates {
        let s = score_candidate(cand, target_title, target_artist, duration_secs);
        if best.map(|(_, bs)| s > bs).unwrap_or(true) {
            best = Some((cand, s));
        }
    }
    let (winner, score) = best?;
    Some((winner.clone(), score))
}

const MIN_CANDIDATE_SCORE: f64 = 0.75;

pub fn replace_or_append_fmt_json3(base_url: &str) -> String {
    if let Some(q_idx) = base_url.find('?') {
        let (path, rest) = base_url.split_at(q_idx + 1);
        let mut found = false;
        let parts: Vec<String> = rest
            .split('&')
            .filter(|p| !p.is_empty())
            .map(|part| {
                if part.starts_with("fmt=") {
                    found = true;
                    "fmt=json3".to_string()
                } else {
                    part.to_string()
                }
            })
            .collect();
        if found {
            return format!("{path}{}", parts.join("&"));
        }
        if parts.is_empty() {
            return format!("{path}fmt=json3");
        }
        format!("{path}{}&fmt=json3", parts.join("&"))
    } else {
        format!("{base_url}?fmt=json3")
    }
}

fn decode_entities(s: &str) -> String {
    s.replace("&amp;", "&")
        .replace("&#39;", "'")
        .replace("&apos;", "'")
        .replace("&quot;", "\"")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace('\n', " ")
}

fn is_sound_effect_marker(token: &str) -> bool {
    let t = token.trim();
    if t.starts_with('[') && t.ends_with(']') && t.len() <= 24 {
        return true;
    }
    if t.starts_with('(') && t.ends_with(')') {
        let inner = t[1..t.len() - 1].to_lowercase();
        if matches!(
            inner.as_str(),
            "music" | "applause" | "laughter" | "cheering" | "inaudible" | "sighs"
        ) {
            return true;
        }
    }
    false
}

fn format_ts(ms: i64, angle: bool) -> String {
    let clamped = ms.max(0);
    let total_cs = clamped / 10;
    let cs = total_cs % 100;
    let total_secs = total_cs / 100;
    let secs = total_secs % 60;
    let mins = total_secs / 60;
    if angle {
        format!("<{mins:02}:{secs:02}.{cs:02}>")
    } else {
        format!("[{mins:02}:{secs:02}.{cs:02}]")
    }
}

/// Converts a YouTube `timedtext` `json3` payload into Splat's LRC format,
/// re-chunking rolling auto-captions into crisp 4–8 word poster lines and keeping
/// enhanced `<mm:ss.xx>` word timestamps when `tOffsetMs` offsets are present.
pub fn json3_to_enhanced_lrc(raw_json: &str) -> Option<String> {
    let root: Value = serde_json::from_str(raw_json).ok()?;
    let events = root.get("events")?.as_array()?;

    let mut words: Vec<TimedWord> = Vec::new();
    let mut any_word_offsets = false;

    for ev in events {
        let start_ms = ev.get("tStartMs").and_then(Value::as_i64).unwrap_or(0);
        let dur_ms = ev.get("dDurationMs").and_then(Value::as_i64).unwrap_or(0);
        let Some(segs) = ev.get("segs").and_then(Value::as_array) else {
            continue;
        };

        let mut seg_items: Vec<(i64, String, bool)> = Vec::new();
        for seg in segs {
            let Some(raw_text) = seg.get("utf8").and_then(Value::as_str) else {
                continue;
            };
            let decoded = decode_entities(raw_text);
            let offset_opt = seg.get("tOffsetMs").and_then(Value::as_i64);
            let has_off = offset_opt.is_some();
            if has_off {
                any_word_offsets = true;
            }
            let seg_ts = start_ms + offset_opt.unwrap_or(0);
            for tok in decoded.split_whitespace() {
                if is_sound_effect_marker(tok) {
                    continue;
                }
                // Drop pure bracketed musical notes ♪
                let cleaned = tok.trim_matches(|c: char| c == '♪' || c == '♫');
                if cleaned.is_empty() {
                    continue;
                }
                seg_items.push((seg_ts, cleaned.to_string(), has_off));
            }
        }

        if seg_items.is_empty() {
            continue;
        }

        // If a single event holds a multi-word manual caption without per-word offsets,
        // distribute timestamps linearly inside the event's duration.
        let all_same_no_off = seg_items.iter().all(|(_, _, h)| !*h);
        if all_same_no_off && seg_items.len() > 1 && dur_ms > 0 {
            let step = (dur_ms as f64) / (seg_items.len() as f64);
            for (i, (_, text, _)) in seg_items.into_iter().enumerate() {
                let w_start = start_ms + (i as f64 * step) as i64;
                let w_end = start_ms + ((i + 1) as f64 * step) as i64;
                words.push(TimedWord {
                    text,
                    start_ms: w_start,
                    end_ms: w_end.max(w_start + 80),
                    has_word_offset: false,
                });
            }
        } else {
            let ev_end = if dur_ms > 0 {
                start_ms + dur_ms
            } else {
                start_ms + 3000
            };
            for (ts, text, has_off) in seg_items {
                words.push(TimedWord {
                    text,
                    start_ms: ts,
                    end_ms: ev_end.max(ts + 120),
                    has_word_offset: has_off,
                });
            }
        }
    }

    if words.is_empty() {
        return None;
    }

    // Clamp each word's end_ms to the next word's start_ms (capped reasonably).
    words.sort_by_key(|w| w.start_ms);
    for i in 0..words.len() {
        if i + 1 < words.len() {
            let next_start = words[i + 1].start_ms;
            if next_start > words[i].start_ms {
                words[i].end_ms = words[i].end_ms.min(next_start).max(words[i].start_ms + 60);
            } else {
                words[i].end_ms = words[i].start_ms + 60;
            }
        }
    }

    // Re-chunk into crisp 4–8 word poster lines for podcasts & spoken word
    let mut lines: Vec<Vec<&TimedWord>> = Vec::new();
    let mut cur: Vec<&TimedWord> = Vec::new();
    let mut cur_chars = 0usize;

    for i in 0..words.len() {
        let w = &words[i];
        let pause_before = if let Some(prev) = cur.last() {
            w.start_ms - prev.end_ms
        } else {
            0
        };

        let should_break_before = !cur.is_empty() && pause_before >= 650;
        if should_break_before {
            lines.push(std::mem::take(&mut cur));
            cur_chars = 0;
        }

        cur_chars += w.text.chars().count() + usize::from(!cur.is_empty());
        cur.push(w);

        let ends_sentence = w.text.ends_with('.') || w.text.ends_with('?') || w.text.ends_with('!');
        let ends_clause = w.text.ends_with(',') || w.text.ends_with(';');
        let break_after = (ends_sentence && cur.len() >= 3)
            || (ends_clause && cur.len() >= 5)
            || cur.len() >= 8
            || (cur.len() >= 4 && cur_chars >= 46);

        if break_after {
            lines.push(std::mem::take(&mut cur));
            cur_chars = 0;
        }
    }
    if !cur.is_empty() {
        lines.push(cur);
    }

    let mut out_lines = Vec::with_capacity(lines.len());
    for (li, chunk) in lines.iter().enumerate() {
        let line_start = chunk.first()?.start_ms;
        let next_line_start = lines.get(li + 1).and_then(|c| c.first()).map(|w| w.start_ms);
        let raw_end = chunk.last()?.end_ms;
        let line_end = match next_line_start {
            Some(ns) if ns > line_start => raw_end.min(ns),
            _ => raw_end,
        }
        .max(line_start + 350);

        if any_word_offsets && chunk.iter().any(|w| w.has_word_offset) {
            let mut parts = Vec::with_capacity(chunk.len() + 2);
            parts.push(format_ts(line_start, false));
            for w in chunk {
                parts.push(format!("{} {}", format_ts(w.start_ms, true), w.text));
            }
            parts.push(format_ts(line_end, true));
            out_lines.push(parts.join(" "));
        } else {
            let text = chunk
                .iter()
                .map(|w| w.text.as_str())
                .collect::<Vec<_>>()
                .join(" ");
            out_lines.push(format!("{} {}", format_ts(line_start, false), text));
        }
    }

    if out_lines.is_empty() {
        None
    } else {
        Some(format!("[re:youtube-transcript]\n{}\n", out_lines.join("\n")))
    }
}

async fn resolve_video_id(
    client: &reqwest::Client,
    req_id: u64,
    artist: &str,
    title: &str,
    duration_secs: u64,
) -> Option<String> {
    let clean_title = title
        .replace(['"', '“', '”'], " ")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    let query = if artist.trim().is_empty() {
        clean_title
    } else {
        format!("{} {}", clean_title, artist.trim())
    };
    if query.is_empty() {
        eprintln!("[youtube] req_id={req_id} empty search query");
        return None;
    }

    let body = json!({
        "context": {
            "client": {
                "clientName": "WEB",
                "clientVersion": "2.20250101.00.00",
                "hl": "en",
                "gl": "US"
            }
        },
        "query": query
    });

    let resp = match client.post(SEARCH_URL).json(&body).send().await {
        Ok(r) => r,
        Err(e) => {
            eprintln!("[youtube] req_id={req_id} search request failed: {e}");
            return None;
        }
    };
    let status = resp.status();
    if !status.is_success() {
        eprintln!("[youtube] req_id={req_id} search HTTP {status} for query=\"{query}\"");
        return None;
    }
    let json: Value = match resp.json().await {
        Ok(j) => j,
        Err(e) => {
            eprintln!("[youtube] req_id={req_id} search JSON parse error: {e}");
            return None;
        }
    };
    let mut candidates = Vec::new();
    collect_video_renderers(&json, &mut candidates);
    let Some((winner, score)) = pick_best_candidate(&candidates, title, artist, duration_secs)
    else {
        eprintln!(
            "[youtube] req_id={req_id} search query=\"{query}\" -> {} candidates, none scored",
            candidates.len()
        );
        return None;
    };
    if score < MIN_CANDIDATE_SCORE {
        eprintln!(
            "[youtube] req_id={req_id} search query=\"{query}\" -> {} candidates; REJECTED top id={} title=\"{}\" channel=\"{}\" len={:?}s score={score:.2} (< {MIN_CANDIDATE_SCORE:.2})",
            candidates.len(),
            winner.video_id,
            winner.title,
            winner.channel,
            winner.length_secs
        );
        return None;
    }
    eprintln!(
        "[youtube] req_id={req_id} search query=\"{query}\" -> {} candidates; SELECTED id={} title=\"{}\" channel=\"{}\" len={:?}s score={score:.2}",
        candidates.len(),
        winner.video_id,
        winner.title,
        winner.channel,
        winner.length_secs
    );
    Some(winner.video_id)
}

fn pick_best_caption_track(tracks: &[Value]) -> Option<String> {
    let score_track = |t: &Value| -> i32 {
        let lang = t.get("languageCode").and_then(Value::as_str).unwrap_or("");
        let kind = t.get("kind").and_then(Value::as_str).unwrap_or("");
        let is_manual = kind != "asr";
        let is_en = lang == "en" || lang.starts_with("en-");
        let mut s = 0;
        if is_manual {
            s += 20;
        }
        if is_en {
            s += 10;
        }
        s
    };

    tracks
        .iter()
        .filter(|t| t.get("baseUrl").and_then(Value::as_str).is_some())
        .max_by_key(|t| score_track(t))
        .and_then(|t| t.get("baseUrl").and_then(Value::as_str))
        .map(|s| s.to_string())
}

async fn fetch_caption_track_url(
    client: &reqwest::Client,
    req_id: u64,
    video_id: &str,
) -> Option<String> {
    let body = json!({
        "context": {
            "client": {
                "clientName": "ANDROID",
                "clientVersion": "20.10.38",
                "hl": "en",
                "gl": "US"
            }
        },
        "videoId": video_id
    });

    let resp = match client.post(PLAYER_URL).json(&body).send().await {
        Ok(r) => r,
        Err(e) => {
            eprintln!("[youtube] req_id={req_id} player request failed for id={video_id}: {e}");
            return None;
        }
    };
    let status = resp.status();
    if !status.is_success() {
        eprintln!("[youtube] req_id={req_id} player HTTP {status} for id={video_id}");
        return None;
    }
    let json: Value = match resp.json().await {
        Ok(j) => j,
        Err(e) => {
            eprintln!("[youtube] req_id={req_id} player JSON parse error for id={video_id}: {e}");
            return None;
        }
    };
    let playability = json
        .get("playabilityStatus")
        .and_then(|p| p.get("status"))
        .and_then(Value::as_str)
        .unwrap_or("unknown");
    let Some(tracks) = json
        .get("captions")
        .and_then(|c| c.get("playerCaptionsTracklistRenderer"))
        .and_then(|r| r.get("captionTracks"))
        .and_then(Value::as_array)
    else {
        eprintln!(
            "[youtube] req_id={req_id} player HTTP {status} playability={playability} tracks=0 (no captionTracks) for id={video_id}"
        );
        return None;
    };
    let summary: Vec<String> = tracks
        .iter()
        .take(10)
        .map(|t| {
            let lang = t.get("languageCode").and_then(Value::as_str).unwrap_or("?");
            let kind = t.get("kind").and_then(Value::as_str).unwrap_or("manual");
            let has_url = t.get("baseUrl").and_then(Value::as_str).is_some();
            format!("{lang}:{kind}:url={has_url}")
        })
        .collect();
    eprintln!(
        "[youtube] req_id={req_id} player HTTP {status} playability={playability} tracks={} [{}]",
        tracks.len(),
        summary.join(", ")
    );
    pick_best_caption_track(tracks)
}

pub async fn fetch_youtube_transcript_lrc(
    client: &reqwest::Client,
    req_id: u64,
    artist: &str,
    title: &str,
    duration_secs: u64,
) -> Option<String> {
    let video_id = resolve_video_id(client, req_id, artist, title, duration_secs).await?;
    let base_url = fetch_caption_track_url(client, req_id, &video_id).await?;
    let url = replace_or_append_fmt_json3(&base_url);

    let resp = match client.get(&url).send().await {
        Ok(r) => r,
        Err(e) => {
            eprintln!("[youtube] req_id={req_id} timedtext request failed: {e}");
            return None;
        }
    };
    let status = resp.status();
    if !status.is_success() {
        eprintln!("[youtube] req_id={req_id} timedtext HTTP {status}");
        return None;
    }
    let raw_json = match resp.text().await {
        Ok(t) => t,
        Err(e) => {
            eprintln!("[youtube] req_id={req_id} timedtext body read error: {e}");
            return None;
        }
    };
    let bytes = raw_json.len();
    match json3_to_enhanced_lrc(&raw_json) {
        Some(lrc) => {
            let lines = lrc.lines().count();
            eprintln!(
                "[youtube] req_id={req_id} timedtext HTTP {status} bytes={bytes} -> {lines} LRC lines"
            );
            Some(lrc)
        }
        None => {
            let preview: String = raw_json.chars().take(120).collect();
            eprintln!(
                "[youtube] req_id={req_id} timedtext HTTP {status} bytes={bytes} -> parse returned None (head={preview:?})"
            );
            None
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::lyrics::parse_lrc;
    use crate::models::WordSource;

    #[test]
    fn parses_youtube_duration_strings() {
        assert_eq!(parse_duration_text("3:45"), Some(225));
        assert_eq!(parse_duration_text("1:02:10"), Some(3730));
        assert_eq!(parse_duration_text(""), None);
        assert_eq!(parse_duration_text("LIVE"), None);
    }

    #[test]
    fn picks_matching_candidate_with_duration_bonus() {
        let cands = vec![
            VideoCandidate {
                video_id: "wrong123".to_string(),
                title: "Deep Tech Podcast Episode 42 Clips".to_string(),
                channel: "Clips Channel".to_string(),
                length_secs: Some(300),
            },
            VideoCandidate {
                video_id: "right456".to_string(),
                title: "Deep Tech Podcast Episode 42".to_string(),
                channel: "Deep Tech".to_string(),
                length_secs: Some(3612),
            },
        ];
        let winner =
            pick_best_candidate(&cands, "Deep Tech Podcast Episode 42", "Deep Tech", 3610)
                .expect("expected candidate");
        assert_eq!(winner.0.video_id, "right456");
    }

    #[test]
    fn ab_tested_title_matches_on_channel_and_duration_synergy() {
        let cands = vec![VideoCandidate {
            video_id: "H3rlLIcQpyE".to_string(),
            title: "Again...".to_string(),
            channel: "Geopold".to_string(),
            length_secs: Some(813),
        }];
        let (winner, score) =
            pick_best_candidate(&cands, "Make Cuba \"Great\" Again", "Geopold", 813)
                .expect("expected candidate");
        assert_eq!(winner.video_id, "H3rlLIcQpyE");
        assert!(score >= MIN_CANDIDATE_SCORE, "expected score >= {MIN_CANDIDATE_SCORE}, got {score}");
    }

    #[test]
    fn replaces_existing_fmt_srv3_with_fmt_json3() {
        let url = "https://www.youtube.com/api/timedtext?v=H3rlLIcQpyE&fmt=srv3&lang=en";
        assert_eq!(
            replace_or_append_fmt_json3(url),
            "https://www.youtube.com/api/timedtext?v=H3rlLIcQpyE&fmt=json3&lang=en"
        );
        let url_no_fmt = "https://www.youtube.com/api/timedtext?v=abc&lang=en";
        assert_eq!(
            replace_or_append_fmt_json3(url_no_fmt),
            "https://www.youtube.com/api/timedtext?v=abc&lang=en&fmt=json3"
        );
        let url_bare = "https://www.youtube.com/api/timedtext";
        assert_eq!(
            replace_or_append_fmt_json3(url_bare),
            "https://www.youtube.com/api/timedtext?fmt=json3"
        );
    }

    #[tokio::test]
    #[ignore]
    async fn live_geopold_transcript_fetch() {
        let client = crate::lrclib::build_http_client();
        let lrc = fetch_youtube_transcript_lrc(
            &client,
            999,
            "Geopold",
            "Make Cuba \"Great\" Again",
            813,
        )
        .await
        .expect("expected live YouTube transcript");
        let parsed = parse_lrc(&lrc);
        assert!(parsed.lines.len() > 20, "expected >20 lines, got {}", parsed.lines.len());
    }

    #[test]
    fn converts_word_level_json3_into_enhanced_lrc() {
        let raw = r#"{
            "events": [
                {
                    "tStartMs": 1000,
                    "dDurationMs": 2200,
                    "segs": [
                        { "utf8": "Hello", "tOffsetMs": 0 },
                        { "utf8": " world", "tOffsetMs": 400 },
                        { "utf8": " [Music]", "tOffsetMs": 700 },
                        { "utf8": " this", "tOffsetMs": 900 },
                        { "utf8": " is", "tOffsetMs": 1200 },
                        { "utf8": " a", "tOffsetMs": 1400 },
                        { "utf8": " podcast.", "tOffsetMs": 1600 }
                    ]
                }
            ]
        }"#;
        let lrc = json3_to_enhanced_lrc(raw).expect("expected LRC output");
        let parsed = parse_lrc(&lrc);
        assert_eq!(parsed.lines.len(), 1);
        assert_eq!(parsed.lines[0].word_source, WordSource::Exact);
        assert_eq!(parsed.lines[0].text, "Hello world this is a podcast.");
        assert_eq!(parsed.lines[0].words[0].start_ms, 1000);
        assert_eq!(parsed.lines[0].words[1].start_ms, 1400);
    }

    #[test]
    fn converts_manual_segment_json3_into_plain_lrc() {
        let raw = r#"{
            "events": [
                {
                    "tStartMs": 500,
                    "dDurationMs": 2000,
                    "segs": [{ "utf8": "Welcome back everyone &amp; friends." }]
                }
            ]
        }"#;
        let lrc = json3_to_enhanced_lrc(raw).expect("expected LRC output");
        let parsed = parse_lrc(&lrc);
        assert_eq!(parsed.lines.len(), 1);
        assert_eq!(parsed.lines[0].text, "Welcome back everyone & friends.");
    }
}
