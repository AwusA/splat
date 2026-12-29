use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WordSource {
    Exact,
    AlignedLive,
    Estimated,
    None,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LyricSource {
    Cache,
    Lrclib,
    Local,
    None,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AlignerState {
    Idle,
    Warming,
    Ready,
    Aligning,
    Error,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncFrame {
    pub track_title: String,
    pub artist: String,
    pub is_playing: bool,
    pub time_ms: i64,
    pub anchor_drift_ms: i64,
    pub offset_ms: i64,
    pub current_word: String,
    pub current_line: String,
    pub next_line: String,
    pub word_progress: f32,
    pub line_progress: f32,
    pub word_source: WordSource,
    pub lyric_source: LyricSource,
    pub aligner_state: AlignerState,
    pub align_latency_ms: i64,
    pub rms: f32,
}

impl Default for SyncFrame {
    fn default() -> Self {
        Self {
            track_title: String::new(),
            artist: String::new(),
            is_playing: false,
            time_ms: 0,
            anchor_drift_ms: 0,
            offset_ms: 0,
            current_word: String::new(),
            current_line: String::new(),
            next_line: String::new(),
            word_progress: 0.0,
            line_progress: 0.0,
            word_source: WordSource::None,
            lyric_source: LyricSource::None,
            aligner_state: AlignerState::Idle,
            align_latency_ms: 0,
            rms: 0.0,
        }
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioBands {
    pub bass: f32,
    pub mid: f32,
    pub high: f32,
    pub rms: f32,
    pub is_beat: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum FontFamily {
    Grotesque,
    Geometric,
    Editorial,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum EnergyPreset {
    NeonTunnel,
    PosterBlock,
    EditorialStack,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ThemeProfile {
    pub bg: String,
    pub fg: String,
    pub accent: String,
    pub accent2: String,
    pub font_family: FontFamily,
    pub energy_preset: EnergyPreset,
}

impl Default for ThemeProfile {
    fn default() -> Self {
        Self {
            bg: "#0b0b0b".to_string(),
            fg: "#f2f2f2".to_string(),
            accent: "#ff4d6d".to_string(),
            accent2: "#4cc9f0".to_string(),
            font_family: FontFamily::Grotesque,
            energy_preset: EnergyPreset::PosterBlock,
        }
    }
}
