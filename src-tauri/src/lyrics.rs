use crate::models::WordSource;

pub const MAX_LINE_DURATION_MS: i64 = 6_000;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WordTiming {
    pub text: String,
    pub start_ms: i64,
    pub end_ms: i64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LyricLine {
    pub start_ms: i64,
    pub end_ms: i64,
    pub text: String,
    pub words: Vec<WordTiming>,
    pub word_source: WordSource,
}

impl LyricLine {
    pub fn apply_aligned_words(&mut self, words: Vec<WordTiming>) {
        if words.is_empty() {
            return;
        }
        self.start_ms = words.first().map(|w| w.start_ms).unwrap_or(self.start_ms);
        self.end_ms = words.last().map(|w| w.end_ms).unwrap_or(self.end_ms);
        self.words = words;
        self.word_source = WordSource::AlignedLive;
    }
}

fn format_lrc_ts(ms: i64, angle: bool) -> String {
    let clamped = ms.max(0);
    let total_cs = clamped / 10;
    let cs = total_cs % 100;
    let total_s = total_cs / 100;
    let s = total_s % 60;
    let m = total_s / 60;
    if angle {
        format!("<{m:02}:{s:02}.{cs:02}>")
    } else {
        format!("[{m:02}:{s:02}.{cs:02}]")
    }
}

#[derive(Debug, Clone, Default)]
pub struct ParsedLyrics {
    pub lines: Vec<LyricLine>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct LyricLookup {
    pub current_word: String,
    pub current_line: String,
    pub next_line: String,
    pub word_progress: f32,
    pub line_progress: f32,
    pub word_source: WordSource,
}

impl Default for LyricLookup {
    fn default() -> Self {
        Self {
            current_word: String::new(),
            current_line: String::new(),
            next_line: String::new(),
            word_progress: 0.0,
            line_progress: 0.0,
            word_source: WordSource::None,
        }
    }
}

fn parse_timestamp_inner(inner: &str) -> Option<i64> {
    let inner = inner.trim();
    let (mins_str, rest) = inner.split_once(':')?;
    if mins_str.is_empty() || !mins_str.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    let (secs_str, frac_str) = match rest.split_once('.') {
        Some((s, f)) => (s, f),
        None => (rest, "0"),
    };
    if secs_str.is_empty() || !secs_str.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    if frac_str.is_empty() || !frac_str.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }

    let mins: i64 = mins_str.parse().ok()?;
    let secs: i64 = secs_str.parse().ok()?;
    let ms: i64 = match frac_str.len() {
        1 => frac_str.parse::<i64>().ok()? * 100,
        2 => frac_str.parse::<i64>().ok()? * 10,
        3 => frac_str.parse::<i64>().ok()?,
        _ => frac_str[..3].parse::<i64>().ok()?,
    };

    Some(mins * 60_000 + secs * 1_000 + ms)
}

fn parse_leading_line_timestamps(line: &str) -> (Vec<i64>, &str) {
    let mut timestamps = Vec::new();
    let mut rest = line.trim_start();

    while let Some(after_open) = rest.strip_prefix('[') {
        let Some(close_idx) = after_open.find(']') else {
            break;
        };
        let inside = &after_open[..close_idx];
        if let Some(ts) = parse_timestamp_inner(inside) {
            timestamps.push(ts);
            rest = after_open[close_idx + 1..].trim_start();
        } else {
            // Non-timestamp tag (e.g., [ar:...], [ti:...]) — stop if no timestamps yet.
            break;
        }
    }

    (timestamps, rest)
}

fn parse_enhanced_words(body: &str, line_start_ms: i64) -> Option<(Vec<WordTiming>, String, Option<i64>)> {
    if !body.contains('<') || !body.contains('>') {
        return None;
    }

    let mut tagged_segments: Vec<(i64, String)> = Vec::new();
    let mut current_ts: Option<i64> = None;
    let mut trailing_end_ms: Option<i64> = None;
    let mut cursor = 0;

    while let Some(rel_open) = body[cursor..].find('<') {
        let open = cursor + rel_open;
        let text_before = body[cursor..open].trim();
        if !text_before.is_empty() {
            if let Some(ts) = current_ts {
                for word in text_before.split_whitespace() {
                    tagged_segments.push((ts, word.to_string()));
                }
            } else {
                // Untimed leading word uses the line start timestamp.
                for word in text_before.split_whitespace() {
                    tagged_segments.push((line_start_ms, word.to_string()));
                }
            }
        }

        let Some(rel_close) = body[open + 1..].find('>') else {
            return None;
        };
        let close = open + 1 + rel_close;
        let inside = &body[open + 1..close];
        if let Some(ts) = parse_timestamp_inner(inside) {
            current_ts = Some(ts);
            cursor = close + 1;
        } else {
            // Not a valid timestamp tag; bail out to plain line parsing.
            return None;
        }
    }

    let remainder = body[cursor..].trim();
    if !remainder.is_empty() {
        let ts = current_ts.unwrap_or(line_start_ms);
        for word in remainder.split_whitespace() {
            tagged_segments.push((ts, word.to_string()));
        }
    } else {
        trailing_end_ms = current_ts;
    }

    if tagged_segments.is_empty() {
        return None;
    }

    let full_text = tagged_segments
        .iter()
        .map(|(_, w)| w.as_str())
        .collect::<Vec<_>>()
        .join(" ");

    let mut words = Vec::with_capacity(tagged_segments.len());
    for i in 0..tagged_segments.len() {
        let (start_ms, ref text) = tagged_segments[i];
        let end_ms = if i + 1 < tagged_segments.len() {
            tagged_segments[i + 1].0.max(start_ms)
        } else if let Some(trail) = trailing_end_ms {
            trail.max(start_ms)
        } else {
            start_ms
        };
        words.push(WordTiming {
            text: text.clone(),
            start_ms,
            end_ms,
        });
    }

    Some((words, full_text, trailing_end_ms))
}

fn build_estimated_words(text: &str, start_ms: i64, end_ms: i64) -> Vec<WordTiming> {
    let tokens: Vec<&str> = text.split_whitespace().collect();
    if tokens.is_empty() {
        return Vec::new();
    }

    let total_dur = (end_ms - start_ms).max(0);
    let weights: Vec<usize> = tokens.iter().map(|w| w.chars().count().max(1)).collect();
    let total_weight: usize = weights.iter().sum();

    let mut words = Vec::with_capacity(tokens.len());
    let mut cum_weight: usize = 0;
    let mut prev_end = start_ms;

    for (i, (token, weight)) in tokens.iter().zip(weights.iter()).enumerate() {
        let w_start = prev_end;
        cum_weight += *weight;
        let w_end = if i + 1 == tokens.len() {
            end_ms
        } else {
            start_ms + ((total_dur as i128 * cum_weight as i128) / total_weight as i128) as i64
        };
        let w_end = w_end.max(w_start);
        words.push(WordTiming {
            text: (*token).to_string(),
            start_ms: w_start,
            end_ms: w_end,
        });
        prev_end = w_end;
    }

    words
}

struct RawLine {
    start_ms: i64,
    body: String,
}

pub fn parse_lrc(input: &str) -> ParsedLyrics {
    let mut raw_lines = Vec::new();

    for line in input.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let (timestamps, body) = parse_leading_line_timestamps(trimmed);
        if timestamps.is_empty() {
            continue;
        }
        for ts in timestamps {
            raw_lines.push(RawLine {
                start_ms: ts,
                body: body.trim().to_string(),
            });
        }
    }

    raw_lines.sort_by_key(|l| l.start_ms);

    let mut lines: Vec<LyricLine> = Vec::with_capacity(raw_lines.len());
    for i in 0..raw_lines.len() {
        let raw = &raw_lines[i];
        let next_start = raw_lines.get(i + 1).map(|l| l.start_ms);

        if raw.body.is_empty() {
            lines.push(LyricLine {
                start_ms: raw.start_ms,
                end_ms: next_start.unwrap_or(raw.start_ms),
                text: String::new(),
                words: Vec::new(),
                word_source: WordSource::None,
            });
            continue;
        }

        let capped_end = next_start
            .map(|n| n.min(raw.start_ms + MAX_LINE_DURATION_MS))
            .unwrap_or(raw.start_ms + MAX_LINE_DURATION_MS)
            .max(raw.start_ms);

        if let Some((mut words, full_text, trailing_end_ms)) =
            parse_enhanced_words(&raw.body, raw.start_ms)
        {
            let line_end_ms = if let Some(trail) = trailing_end_ms {
                let bounded = next_start.map(|n| trail.min(n)).unwrap_or(trail);
                bounded.max(raw.start_ms)
            } else {
                if let Some(last) = words.last_mut() {
                    if last.end_ms <= last.start_ms {
                        last.end_ms = capped_end.max(last.start_ms);
                    }
                }
                words
                    .last()
                    .map(|w| w.end_ms)
                    .unwrap_or(capped_end)
                    .max(raw.start_ms)
            };

            lines.push(LyricLine {
                start_ms: raw.start_ms,
                end_ms: line_end_ms,
                text: full_text,
                words,
                word_source: WordSource::Exact,
            });
        } else {
            let words = build_estimated_words(&raw.body, raw.start_ms, capped_end);
            lines.push(LyricLine {
                start_ms: raw.start_ms,
                end_ms: capped_end,
                text: raw.body.clone(),
                words,
                word_source: WordSource::Estimated,
            });
        }
    }

    ParsedLyrics { lines }
}

impl ParsedLyrics {
    pub fn lookup(&self, time_ms: i64) -> LyricLookup {
        if self.lines.is_empty() {
            return LyricLookup::default();
        }

        // Find the last line whose start_ms <= time_ms.
        let active_idx = self.lines.iter().rposition(|l| l.start_ms <= time_ms);

        let next_line_from = |start_idx: usize| -> String {
            self.lines[start_idx..]
                .iter()
                .find(|l| !l.text.is_empty())
                .map(|l| l.text.clone())
                .unwrap_or_default()
        };

        let Some(idx) = active_idx else {
            return LyricLookup {
                next_line: next_line_from(0),
                ..Default::default()
            };
        };

        let line = &self.lines[idx];
        let next_line = next_line_from(idx + 1);

        if line.text.is_empty() || time_ms >= line.end_ms {
            return LyricLookup {
                next_line,
                ..Default::default()
            };
        }

        let word_source = line.word_source;

        let word = line
            .words
            .iter()
            .rfind(|w| w.start_ms <= time_ms)
            .or_else(|| line.words.first());

        let (current_word, word_progress) = if let Some(w) = word {
            let dur = (w.end_ms - w.start_ms).max(1) as f32;
            let progress = ((time_ms - w.start_ms) as f32 / dur).clamp(0.0, 1.0);
            (w.text.clone(), progress)
        } else {
            (String::new(), 0.0)
        };

        let line_dur = (line.end_ms - line.start_ms).max(1) as f32;
        let linear_progress = ((time_ms - line.start_ms) as f32 / line_dur).clamp(0.0, 1.0);
        let line_progress = if matches!(word_source, WordSource::Exact | WordSource::AlignedLive)
            && !line.words.is_empty()
        {
            piecewise_word_line_progress(&line.words, time_ms).unwrap_or(linear_progress)
        } else {
            linear_progress
        };

        LyricLookup {
            current_word,
            current_line: line.text.clone(),
            next_line,
            word_progress,
            line_progress,
            word_source,
        }
    }

    pub fn to_enhanced_lrc(&self) -> String {
        let mut out = Vec::with_capacity(self.lines.len());
        for line in &self.lines {
            if line.text.is_empty() {
                out.push(format_lrc_ts(line.start_ms, false));
                continue;
            }
            match line.word_source {
                WordSource::Exact | WordSource::AlignedLive if !line.words.is_empty() => {
                    let mut parts = Vec::with_capacity(line.words.len() + 2);
                    parts.push(format_lrc_ts(line.start_ms, false));
                    for w in &line.words {
                        parts.push(format!("{} {}", format_lrc_ts(w.start_ms, true), w.text));
                    }
                    let last_end = line.words.last().map(|w| w.end_ms).unwrap_or(line.end_ms);
                    parts.push(format_lrc_ts(last_end, true));
                    out.push(parts.join(" "));
                }
                _ => {
                    out.push(format!("{} {}", format_lrc_ts(line.start_ms, false), line.text));
                }
            }
        }
        out.join("\n") + "\n"
    }
}

fn piecewise_word_line_progress(words: &[WordTiming], time_ms: i64) -> Option<f32> {
    if words.is_empty() {
        return None;
    }
    let first_start = words.first()?.start_ms;
    let last_end = words.last()?.end_ms;
    if last_end <= first_start {
        return None;
    }
    if time_ms <= first_start {
        return Some(0.0);
    }
    if time_ms >= last_end {
        return Some(1.0);
    }

    let mut total_weight: usize = 0;
    let mut spans: Vec<(usize, usize)> = Vec::with_capacity(words.len());
    for (i, w) in words.iter().enumerate() {
        let char_w = w.text.chars().count().max(1);
        let start_c = total_weight;
        let end_c = start_c + char_w;
        spans.push((start_c, end_c));
        total_weight = end_c;
        if i + 1 < words.len() {
            total_weight += 1; // space between words
        }
    }
    if total_weight == 0 {
        return None;
    }

    let idx = words.iter().rposition(|w| w.start_ms <= time_ms).unwrap_or(0);
    let w = &words[idx];
    let (start_c, end_c) = spans[idx];
    let word_dur = (w.end_ms - w.start_ms).max(1) as f32;
    let local_p = ((time_ms - w.start_ms) as f32 / word_dur).clamp(0.0, 1.0);
    let pos_c = start_c as f32 + (end_c - start_c) as f32 * local_p;
    Some((pos_c / total_weight as f32).clamp(0.0, 1.0))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_enhanced_word_tags_and_trailing_end() {
        let lrc = "\
[ti:Test]
[00:01.00] <00:01.00> Lanterns <00:01.50> hum <00:02.00>
[00:02.50] <00:02.50> Bright <00:03.00> now <00:03.60>
";
        let parsed = parse_lrc(lrc);
        assert_eq!(parsed.lines.len(), 2);
        let first = &parsed.lines[0];
        assert_eq!(first.word_source, WordSource::Exact);
        assert_eq!(first.text, "Lanterns hum");
        assert_eq!(first.words.len(), 2);
        assert_eq!(first.words[0].start_ms, 1000);
        assert_eq!(first.words[0].end_ms, 1500);
        assert_eq!(first.words[1].start_ms, 1500);
        assert_eq!(first.words[1].end_ms, 2000);
        assert_eq!(first.end_ms, 2000);

        let mid = parsed.lookup(1250);
        assert_eq!(mid.current_word, "Lanterns");
        assert_eq!(mid.word_source, WordSource::Exact);
        assert!((mid.word_progress - 0.5).abs() < 1e-4);
        // Piecewise word-level progress: halfway through "Lanterns" (8 chars) of "Lanterns hum" (12 chars)
        assert!((mid.line_progress - (4.0 / 12.0)).abs() < 1e-4);
        assert_eq!(mid.next_line, "Bright now");

        let gap = parsed.lookup(2200);
        assert_eq!(gap.word_source, WordSource::None);
        assert!(gap.current_word.is_empty());
        assert_eq!(gap.line_progress, 0.0);
        assert_eq!(gap.next_line, "Bright now");
    }

    #[test]
    fn parses_three_digit_ms_timestamps() {
        let lrc = "[00:05.125] <00:05.125> Alpha <00:05.625> Beta <00:06.125>\n";
        let parsed = parse_lrc(lrc);
        assert_eq!(parsed.lines[0].start_ms, 5125);
        assert_eq!(parsed.lines[0].words[1].start_ms, 5625);
        assert_eq!(parsed.lines[0].end_ms, 6125);
    }

    #[test]
    fn estimated_pacing_splits_by_char_count_and_caps_at_six_seconds() {
        let lrc = "\
[00:00.00] aa bbbbbbbb
[00:10.00] next line
";
        let parsed = parse_lrc(lrc);
        let first = &parsed.lines[0];
        assert_eq!(first.word_source, WordSource::Estimated);
        assert_eq!(first.end_ms, 6000); // capped at 6s
        assert_eq!(first.words.len(), 2);
        // "aa" = 2 chars, "bbbbbbbb" = 8 chars => 20% / 80% of 6000ms
        assert_eq!(first.words[0].start_ms, 0);
        assert_eq!(first.words[0].end_ms, 1200);
        assert_eq!(first.words[1].start_ms, 1200);
        assert_eq!(first.words[1].end_ms, 6000);

        let est = parsed.lookup(1500);
        assert_eq!(est.current_word, "bbbbbbbb");
        assert_eq!(est.word_source, WordSource::Estimated);
        assert!((est.line_progress - 0.25).abs() < 1e-4);
        assert_eq!(est.next_line, "next line");

        let start = parsed.lookup(0);
        assert_eq!(start.line_progress, 0.0);
    }

    #[test]
    fn empty_timestamp_line_creates_instrumental_break() {
        let lrc = "\
[00:00.00] First line here
[00:02.00]
[00:05.00] Second line here
";
        let parsed = parse_lrc(lrc);
        assert_eq!(parsed.lines[0].end_ms, 2000);
        let during_gap = parsed.lookup(3000);
        assert_eq!(during_gap.word_source, WordSource::None);
        assert_eq!(during_gap.current_word, "");
        assert_eq!(during_gap.next_line, "Second line here");
    }

    #[test]
    fn enhanced_lrc_roundtrip_turns_aligned_live_into_exact() {
        let mut parsed = parse_lrc("[00:01.00] Hello world\n[00:04.00] Next line\n");
        assert_eq!(parsed.lines[0].word_source, WordSource::Estimated);
        parsed.lines[0].apply_aligned_words(vec![
            WordTiming {
                text: "Hello".to_string(),
                start_ms: 1120,
                end_ms: 1580,
            },
            WordTiming {
                text: "world".to_string(),
                start_ms: 1580,
                end_ms: 2100,
            },
        ]);
        assert_eq!(parsed.lines[0].word_source, WordSource::AlignedLive);

        let serialized = parsed.to_enhanced_lrc();
        let reloaded = parse_lrc(&serialized);
        assert_eq!(reloaded.lines[0].word_source, WordSource::Exact);
        assert_eq!(reloaded.lines[0].words[0].start_ms, 1120);
        assert_eq!(reloaded.lines[0].words[1].start_ms, 1580);
        assert_eq!(reloaded.lines[0].words[1].end_ms, 2100);
        assert_eq!(reloaded.lines[1].word_source, WordSource::Estimated);
    }

    #[test]
    fn piecewise_line_progress_tracks_uneven_word_timings() {
        // Word 1 ("Hi", 2 chars) lasts 200ms, Word 2 ("forever", 7 chars) lasts 1800ms
        let lrc = "[00:00.00] <00:00.00> Hi <00:00.20> forever <00:02.00>\n";
        let parsed = parse_lrc(lrc);
        assert_eq!(parsed.lines[0].word_source, WordSource::Exact);

        // At 200ms (start of "forever"): linear would be 0.10, piecewise is 3/10 = 0.30
        let at_200 = parsed.lookup(200);
        assert!(
            (at_200.line_progress - 0.30).abs() < 0.02,
            "expected ~0.30 at word 2 start, got {}",
            at_200.line_progress
        );

        // At 1100ms (halfway through "forever"): piecewise is (3 + 3.5)/10 = 0.65
        let at_1100 = parsed.lookup(1100);
        assert!(
            (at_1100.line_progress - 0.65).abs() < 0.02,
            "expected ~0.65 mid word 2, got {}",
            at_1100.line_progress
        );
    }

    #[test]
    fn estimated_lines_keep_linear_line_progress() {
        let lrc = "[00:00.00] Simple line\n[00:02.00] Next\n";
        let parsed = parse_lrc(lrc);
        assert_eq!(parsed.lines[0].word_source, WordSource::Estimated);
        let mid = parsed.lookup(1000);
        assert!((mid.line_progress - 0.50).abs() < 0.01);
    }
}
