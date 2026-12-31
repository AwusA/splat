use std::collections::HashMap;

use base64::Engine;
use image::codecs::jpeg::JpegEncoder;
use image::imageops::FilterType;

use crate::models::{EnergyPreset, FontFamily, ThemeProfile};

pub const MIN_FG_BG_CONTRAST: f64 = 7.0;

fn srgb_to_linear(channel: u8) -> f64 {
    let c = channel as f64 / 255.0;
    if c <= 0.04045 {
        c / 12.92
    } else {
        ((c + 0.055) / 1.055).powf(2.4)
    }
}

pub fn relative_luminance(rgb: [u8; 3]) -> f64 {
    0.2126 * srgb_to_linear(rgb[0])
        + 0.7152 * srgb_to_linear(rgb[1])
        + 0.0722 * srgb_to_linear(rgb[2])
}

pub fn contrast_ratio(a: [u8; 3], b: [u8; 3]) -> f64 {
    let la = relative_luminance(a);
    let lb = relative_luminance(b);
    let (hi, lo) = if la >= lb { (la, lb) } else { (lb, la) };
    (hi + 0.05) / (lo + 0.05)
}

fn to_hex(rgb: [u8; 3]) -> String {
    format!("#{:02x}{:02x}{:02x}", rgb[0], rgb[1], rgb[2])
}

fn rgb_to_hsl(rgb: [u8; 3]) -> (f32, f32, f32) {
    let r = rgb[0] as f32 / 255.0;
    let g = rgb[1] as f32 / 255.0;
    let b = rgb[2] as f32 / 255.0;
    let max = r.max(g).max(b);
    let min = r.min(g).min(b);
    let l = (max + min) * 0.5;
    let d = max - min;
    if d < 1e-5 {
        return (0.0, 0.0, l);
    }
    let s = if l > 0.5 {
        d / (2.0 - max - min)
    } else {
        d / (max + min)
    };
    let h = if (max - r).abs() < 1e-5 {
        ((g - b) / d + if g < b { 6.0 } else { 0.0 }) * 60.0
    } else if (max - g).abs() < 1e-5 {
        ((b - r) / d + 2.0) * 60.0
    } else {
        ((r - g) / d + 4.0) * 60.0
    };
    (h % 360.0, s.clamp(0.0, 1.0), l.clamp(0.0, 1.0))
}

fn hsl_to_rgb(h: f32, s: f32, l: f32) -> [u8; 3] {
    let h = ((h % 360.0) + 360.0) % 360.0;
    let s = s.clamp(0.0, 1.0);
    let l = l.clamp(0.0, 1.0);
    let c = (1.0 - (2.0 * l - 1.0).abs()) * s;
    let x = c * (1.0 - ((h / 60.0) % 2.0 - 1.0).abs());
    let m = l - c * 0.5;

    let (r1, g1, b1) = match h as u32 {
        0..=59 => (c, x, 0.0),
        60..=119 => (x, c, 0.0),
        120..=179 => (0.0, c, x),
        180..=239 => (0.0, x, c),
        240..=299 => (x, 0.0, c),
        _ => (c, 0.0, x),
    };
    [
        ((r1 + m) * 255.0).round().clamp(0.0, 255.0) as u8,
        ((g1 + m) * 255.0).round().clamp(0.0, 255.0) as u8,
        ((b1 + m) * 255.0).round().clamp(0.0, 255.0) as u8,
    ]
}

fn rgb_chroma(rgb: [u8; 3]) -> f32 {
    let max = rgb[0].max(rgb[1]).max(rgb[2]) as f32;
    let min = rgb[0].min(rgb[1]).min(rgb[2]) as f32;
    (max - min) / 255.0
}

fn hue_distance(a: f32, b: f32) -> f32 {
    let diff = (a - b).abs() % 360.0;
    if diff > 180.0 {
        360.0 - diff
    } else {
        diff
    }
}

fn ensure_high_contrast_fg(bg: [u8; 3]) -> [u8; 3] {
    let bg_lum = relative_luminance(bg);
    let candidates: [[u8; 3]; 4] = if bg_lum > 0.35 {
        [[18, 18, 22], [12, 12, 14], [5, 5, 6], [0, 0, 0]]
    } else {
        [[242, 242, 240], [248, 248, 246], [252, 252, 252], [255, 255, 255]]
    };
    for c in candidates {
        if contrast_ratio(c, bg) >= MIN_FG_BG_CONTRAST {
            return c;
        }
    }
    if bg_lum > 0.35 {
        [0, 0, 0]
    } else {
        [255, 255, 255]
    }
}

pub fn default_blob_palette() -> [String; 5] {
    [
        "#ff4d6d".to_string(),
        "#4cc9f0".to_string(),
        "#ffb703".to_string(),
        "#8338ec".to_string(),
        "#fb8500".to_string(),
    ]
}

#[allow(dead_code)]
pub fn extract_theme_from_rgb(pixels: &[[u8; 3]]) -> ThemeProfile {
    extract_theme_with_palette_from_rgb(pixels).0
}

pub fn extract_theme_with_palette_from_rgb(pixels: &[[u8; 3]]) -> (ThemeProfile, [String; 5]) {
    if pixels.is_empty() {
        return (ThemeProfile::default(), default_blob_palette());
    }

    // Coarse 5-bit-per-channel quantization (32 levels/channel) into weighted buckets.
    let mut buckets: HashMap<(u8, u8, u8), (u64, u64, u64, u64)> = HashMap::new();
    let mut sat_sum = 0.0f64;
    let mut lum_sum = 0.0f64;

    for &rgb in pixels {
        let key = (rgb[0] >> 3, rgb[1] >> 3, rgb[2] >> 3);
        let entry = buckets.entry(key).or_insert((0, 0, 0, 0));
        entry.0 += 1;
        entry.1 += rgb[0] as u64;
        entry.2 += rgb[1] as u64;
        entry.3 += rgb[2] as u64;

        let (_, s, l) = rgb_to_hsl(rgb);
        sat_sum += s as f64;
        lum_sum += l as f64;
    }

    let avg_sat = (sat_sum / pixels.len() as f64) as f32;
    let avg_lum = (lum_sum / pixels.len() as f64) as f32;

    let mut swatches: Vec<([u8; 3], u64, f32, f32, f32)> = buckets
        .into_values()
        .map(|(count, r, g, b)| {
            let rgb = [(r / count) as u8, (g / count) as u8, (b / count) as u8];
            let (h, s, l) = rgb_to_hsl(rgb);
            (rgb, count, h, s, l)
        })
        .collect();

    swatches.sort_by(|a, b| b.1.cmp(&a.1));

    let dominant = swatches[0];
    // Bright low-saturation covers get a clean warm off-white canvas; otherwise deepen dominant hue.
    let bg = if avg_lum > 0.68 && avg_sat < 0.28 {
        hsl_to_rgb(dominant.2, (dominant.3 * 0.18).min(0.08), 0.94)
    } else {
        hsl_to_rgb(dominant.2, (dominant.3 * 0.55).min(0.45), (dominant.4 * 0.24).clamp(0.05, 0.12))
    };

    let fg = ensure_high_contrast_fg(bg);

    // Pick accents from 24 hue-sector clusters (15° per bin) built solely from pre-filtered
    // chromatic pixels so near-black backgrounds, near-white text, and muddy transition bins
    // cannot drown out vivid accents on high-frequency multicolored covers (e.g. In Rainbows).
    #[derive(Clone, Copy, Default)]
    struct HueBin {
        count: u64,
        weight_sum: f64,
        r_wsum: f64,
        g_wsum: f64,
        b_wsum: f64,
        chroma_sum: f64,
        sat_sum: f64,
    }

    let mut hue_bins = [HueBin::default(); 24];
    let mut chromatic_count: u64 = 0;

    for &rgb in pixels {
        let chroma = rgb_chroma(rgb);
        let (h, s, l) = rgb_to_hsl(rgb);
        if l > 0.07 && l < 0.91 && s >= 0.16 && chroma >= 0.10 {
            let bin_idx = ((h / 15.0).floor() as usize) % 24;
            let w = (chroma * s) as f64;
            let bin = &mut hue_bins[bin_idx];
            bin.count += 1;
            bin.weight_sum += w;
            bin.r_wsum += rgb[0] as f64 * w;
            bin.g_wsum += rgb[1] as f64 * w;
            bin.b_wsum += rgb[2] as f64 * w;
            bin.chroma_sum += chroma as f64;
            bin.sat_sum += s as f64;
            chromatic_count += 1;
        }
    }

    struct HueCluster {
        count: u64,
        h: f32,
        s: f32,
        l: f32,
        avg_chroma: f32,
        avg_sat: f32,
        coverage: f32,
        chroma_share: f32,
    }

    let total_pixels = pixels.len() as f32;
    let total_chromatic = chromatic_count.max(1) as f32;
    let clusters: Vec<HueCluster> = hue_bins
        .iter()
        .filter(|b| b.count > 0 && b.weight_sum > 0.0)
        .map(|b| {
            let rgb = [
                (b.r_wsum / b.weight_sum).round().clamp(0.0, 255.0) as u8,
                (b.g_wsum / b.weight_sum).round().clamp(0.0, 255.0) as u8,
                (b.b_wsum / b.weight_sum).round().clamp(0.0, 255.0) as u8,
            ];
            let (h, s, l) = rgb_to_hsl(rgb);
            HueCluster {
                count: b.count,
                h,
                s,
                l,
                avg_chroma: (b.chroma_sum / b.count as f64) as f32,
                avg_sat: (b.sat_sum / b.count as f64) as f32,
                coverage: b.count as f32 / total_pixels,
                chroma_share: b.count as f32 / total_chromatic,
            }
        })
        .collect();

    let min_chromatic_total = ((pixels.len() / 200) as u64).max(3);
    let min_cluster_count = ((pixels.len() / 500) as u64).max(3);
    let ac1_score = |c: &HueCluster| c.coverage * (0.35 + 0.65 * c.avg_chroma.sqrt());
    let accent_cluster = if chromatic_count >= min_chromatic_total {
        // Area-first perceptual score requiring >= 8% share of chromatic pixels;
        // relax only when no single hue cluster reaches 8% (e.g. sparse multicolored text).
        clusters
            .iter()
            .filter(|c| c.count >= min_cluster_count && c.chroma_share >= 0.08)
            .max_by(|a, b| ac1_score(a).total_cmp(&ac1_score(b)))
            .or_else(|| {
                clusters
                    .iter()
                    .filter(|c| c.count >= min_cluster_count)
                    .max_by(|a, b| ac1_score(a).total_cmp(&ac1_score(b)))
            })
    } else {
        None
    };

    let is_light_bg = relative_luminance(bg) > 0.35;
    let (accent, accent2, blob_rgbs) = match accent_cluster {
        Some(sw) => {
            let a1 = hsl_to_rgb(
                sw.h,
                sw.s.clamp(0.32, 0.85),
                if is_light_bg {
                    sw.l.clamp(0.30, 0.46)
                } else {
                    sw.l.clamp(0.42, 0.58)
                },
            );
            let (accent_h, accent_s, accent_l) = rgb_to_hsl(a1);

            // Pick a genuine secondary chromatic cluster (>= 35° away, >= 1.5% of chromatic pixels),
            // or derive an analogous same-family tonal step (+26° shift) when no second real hue exists.
            let min_sec_count = ((pixels.len() / 400) as u64).max(3);
            let accent2_candidate = clusters
                .iter()
                .filter(|c| {
                    c.count >= min_sec_count
                        && c.chroma_share >= 0.015
                        && c.avg_chroma >= 0.13
                        && c.avg_sat >= 0.18
                        && hue_distance(c.h, accent_h) >= 35.0
                })
                .max_by(|a, b| {
                    let score_a = a.coverage.sqrt()
                        * a.avg_chroma
                        * (1.0 + 0.25 * (hue_distance(a.h, accent_h) / 180.0));
                    let score_b = b.coverage.sqrt()
                        * b.avg_chroma
                        * (1.0 + 0.25 * (hue_distance(b.h, accent_h) / 180.0));
                    score_a.total_cmp(&score_b)
                });

            let mut picked_hues = vec![accent_h];
            let a2 = match accent2_candidate {
                Some(sec) => {
                    let rgb = hsl_to_rgb(
                        sec.h,
                        sec.s.clamp(0.30, 0.82),
                        if is_light_bg {
                            sec.l.clamp(0.32, 0.48)
                        } else {
                            sec.l.clamp(0.40, 0.58)
                        },
                    );
                    picked_hues.push(rgb_to_hsl(rgb).0);
                    rgb
                }
                None => {
                    let analog_l = if accent_l > 0.50 {
                        (accent_l - 0.13).clamp(0.30, 0.58)
                    } else {
                        (accent_l + 0.13).clamp(0.34, 0.64)
                    };
                    hsl_to_rgb(
                        (accent_h + 26.0) % 360.0,
                        (accent_s * 0.78).clamp(0.24, 0.72),
                        analog_l,
                    )
                }
            };

            let mut picked_rgbs = vec![a1, a2];
            let min_extra_count = ((pixels.len() / 550) as u64).max(2);
            const ANALOG_STEPS: [(f32, f32, f32); 3] = [
                (14.0, 0.88, 0.11),
                (-14.0, 0.82, -0.11),
                (22.0, 0.75, 0.05),
            ];

            for slot_idx in 2..5 {
                let candidate = clusters
                    .iter()
                    .filter(|c| {
                        c.count >= min_extra_count
                            && c.chroma_share >= 0.012
                            && c.avg_chroma >= 0.12
                            && c.avg_sat >= 0.18
                            && picked_hues.iter().all(|&ph| hue_distance(c.h, ph) >= 22.0)
                    })
                    .max_by(|a, b| {
                        let min_da = picked_hues
                            .iter()
                            .map(|&ph| hue_distance(a.h, ph))
                            .fold(180.0f32, f32::min);
                        let min_db = picked_hues
                            .iter()
                            .map(|&ph| hue_distance(b.h, ph))
                            .fold(180.0f32, f32::min);
                        let score_a = a.coverage.sqrt()
                            * a.avg_chroma
                            * (1.0 + 0.20 * (min_da / 180.0));
                        let score_b = b.coverage.sqrt()
                            * b.avg_chroma
                            * (1.0 + 0.20 * (min_db / 180.0));
                        score_a.total_cmp(&score_b)
                    });

                let rgb = match candidate {
                    Some(c) => {
                        let out = hsl_to_rgb(
                            c.h,
                            c.s.clamp(0.30, 0.86),
                            if is_light_bg {
                                c.l.clamp(0.32, 0.48)
                            } else {
                                c.l.clamp(0.40, 0.60)
                            },
                        );
                        picked_hues.push(rgb_to_hsl(out).0);
                        out
                    }
                    None => {
                        // Few-hue or single-hue cover: derive subtle same-family tonal variation (no synthetic jumps).
                        let base = picked_rgbs[slot_idx % picked_rgbs.len()];
                        let (bh, bs, bl) = rgb_to_hsl(base);
                        let (dh, sm, dl) = ANALOG_STEPS[slot_idx - 2];
                        let target_l = if is_light_bg {
                            (bl + dl).clamp(0.26, 0.56)
                        } else {
                            (bl + dl).clamp(0.30, 0.68)
                        };
                        hsl_to_rgb((bh + dh + 360.0) % 360.0, (bs * sm).clamp(0.18, 0.78), target_l)
                    }
                };
                picked_rgbs.push(rgb);
            }

            (
                a1,
                a2,
                [
                    picked_rgbs[0],
                    picked_rgbs[1],
                    picked_rgbs[2],
                    picked_rgbs[3],
                    picked_rgbs[4],
                ],
            )
        }
        None => {
            // Monochrome cover: keep warm/neutral editorial ink tones with low chroma across all 5 slots
            let s_cap = if is_light_bg { 0.14 } else { 0.14 };
            let ls = if is_light_bg {
                [0.28f32, 0.48, 0.38, 0.58, 0.22]
            } else {
                [0.78f32, 0.54, 0.66, 0.42, 0.84]
            };
            let slots = [
                hsl_to_rgb(dominant.2, dominant.3.min(if is_light_bg { 0.16 } else { s_cap }), ls[0]),
                hsl_to_rgb(dominant.2, dominant.3.min(s_cap.min(0.14)), ls[1]),
                hsl_to_rgb(dominant.2, dominant.3.min(0.12), ls[2]),
                hsl_to_rgb(dominant.2, dominant.3.min(0.11), ls[3]),
                hsl_to_rgb(dominant.2, dominant.3.min(0.10), ls[4]),
            ];
            (slots[0], slots[1], slots)
        }
    };

    let (font_family, energy_preset) = if avg_sat > 0.52 && avg_lum < 0.55 {
        (FontFamily::Geometric, EnergyPreset::NeonTunnel)
    } else if avg_lum > 0.65 && avg_sat < 0.30 {
        (FontFamily::Editorial, EnergyPreset::EditorialStack)
    } else {
        (FontFamily::Grotesque, EnergyPreset::PosterBlock)
    };

    let profile = ThemeProfile {
        bg: to_hex(bg),
        fg: to_hex(fg),
        accent: to_hex(accent),
        accent2: to_hex(accent2),
        font_family,
        energy_preset,
    };
    let blob_palette = [
        to_hex(blob_rgbs[0]),
        to_hex(blob_rgbs[1]),
        to_hex(blob_rgbs[2]),
        to_hex(blob_rgbs[3]),
        to_hex(blob_rgbs[4]),
    ];
    (profile, blob_palette)
}

#[allow(dead_code)]
pub fn extract_theme_from_bytes(bytes: &[u8]) -> ThemeProfile {
    extract_theme_with_origin(Some(bytes)).0
}

/// Extracts a `ThemeProfile` alongside a diagnostic art-source label:
/// `"ok"` (thumbnail decoded), `"fallback"` (decode failed), or `"none"` (no bytes provided).
#[allow(dead_code)]
pub fn extract_theme_with_origin(bytes: Option<&[u8]>) -> (ThemeProfile, &'static str) {
    let (theme, src, _) = extract_theme_with_preview(bytes);
    (theme, src)
}

/// Extracts a `ThemeProfile`, diagnostic art-source label (`"ok"` | `"fallback"` | `"none"`),
/// and a small JPEG data URL preview of the decoded artwork for the Telemetry panel.
#[allow(dead_code)]
pub fn extract_theme_with_preview(
    bytes: Option<&[u8]>,
) -> (ThemeProfile, &'static str, Option<String>) {
    let (theme, _, src, preview) = extract_theme_with_palette(bytes);
    (theme, src, preview)
}

/// Extracts a `ThemeProfile`, 5-color `blob_palette` (`AC1`–`AC5`), diagnostic art-source label
/// (`"ok"` | `"fallback"` | `"none"`), and a small JPEG data URL preview.
pub fn extract_theme_with_palette(
    bytes: Option<&[u8]>,
) -> (ThemeProfile, [String; 5], &'static str, Option<String>) {
    let Some(raw) = bytes else {
        return (ThemeProfile::default(), default_blob_palette(), "none", None);
    };
    let Ok(img) = image::load_from_memory(raw) else {
        return (ThemeProfile::default(), default_blob_palette(), "fallback", None);
    };
    // Use nearest-neighbor downsampling to avoid bilinearly blurring thin bright hues into dark backgrounds.
    let thumb = img.resize(96, 96, FilterType::Nearest).to_rgb8();
    let pixels: Vec<[u8; 3]> = thumb.pixels().map(|p| p.0).collect();
    let (theme, blob_palette) = extract_theme_with_palette_from_rgb(&pixels);

    let preview = img.thumbnail(96, 96).to_rgb8();
    let mut buf = Vec::new();
    let data_url = JpegEncoder::new_with_quality(&mut buf, 82)
        .encode_image(&preview)
        .ok()
        .map(|()| {
            format!(
                "data:image/jpeg;base64,{}",
                base64::engine::general_purpose::STANDARD.encode(&buf)
            )
        });

    (theme, blob_palette, "ok", data_url)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parse_hex(hex: &str) -> [u8; 3] {
        let h = hex.trim_start_matches('#');
        [
            u8::from_str_radix(&h[0..2], 16).unwrap(),
            u8::from_str_radix(&h[2..4], 16).unwrap(),
            u8::from_str_radix(&h[4..6], 16).unwrap(),
        ]
    }

    #[test]
    fn default_theme_meets_7_to_1_contrast() {
        let t = ThemeProfile::default();
        assert!(contrast_ratio(parse_hex(&t.fg), parse_hex(&t.bg)) >= MIN_FG_BG_CONTRAST);
    }

    #[test]
    fn dark_vibrant_cover_extracts_neon_tunnel_with_high_contrast() {
        let mut pixels = vec![[30, 10, 60]; 200];
        pixels.extend(vec![[255, 40, 140]; 80]);
        pixels.extend(vec![[20, 220, 240]; 40]);

        let t = extract_theme_from_rgb(&pixels);
        assert!(contrast_ratio(parse_hex(&t.fg), parse_hex(&t.bg)) >= MIN_FG_BG_CONTRAST);
        assert_eq!(t.energy_preset, EnergyPreset::NeonTunnel);
        assert_ne!(t.accent, t.accent2);
    }

    #[test]
    fn bright_neutral_cover_extracts_editorial_off_white_with_high_contrast() {
        let mut pixels = vec![[240, 238, 232]; 250];
        pixels.extend(vec![[180, 70, 50]; 30]);

        let t = extract_theme_from_rgb(&pixels);
        let bg = parse_hex(&t.bg);
        let fg = parse_hex(&t.fg);
        assert!(relative_luminance(bg) > 0.7);
        assert!(contrast_ratio(fg, bg) >= MIN_FG_BG_CONTRAST);
        assert_eq!(t.energy_preset, EnergyPreset::EditorialStack);
        assert_eq!(t.font_family, FontFamily::Editorial);
    }

    #[test]
    fn invalid_image_bytes_fall_back_cleanly() {
        let (t, src) = extract_theme_with_origin(Some(b"not an image"));
        assert_eq!(t, ThemeProfile::default());
        assert_eq!(src, "fallback");
        let (t2, src2) = extract_theme_with_origin(None);
        assert_eq!(t2, ThemeProfile::default());
        assert_eq!(src2, "none");
    }

    #[test]
    fn valid_image_returns_jpeg_data_url_preview() {
        let img = image::RgbImage::from_pixel(16, 12, image::Rgb([40, 120, 200]));
        let mut png_bytes = Vec::new();
        img.write_to(&mut std::io::Cursor::new(&mut png_bytes), image::ImageFormat::Png)
            .unwrap();

        let (_t, src, preview) = extract_theme_with_preview(Some(&png_bytes));
        assert_eq!(src, "ok");
        let url = preview.expect("expected preview data url for valid image");
        assert!(url.starts_with("data:image/jpeg;base64,"), "unexpected url prefix: {url}");

        let (_, src_none, preview_none) = extract_theme_with_preview(None);
        assert_eq!(src_none, "none");
        assert!(preview_none.is_none());

        let (_, src_bad, preview_bad) = extract_theme_with_preview(Some(b"not an image"));
        assert_eq!(src_bad, "fallback");
        assert!(preview_bad.is_none());
    }

    #[test]
    fn high_frequency_multicolor_dark_cover_extracts_two_vivid_accents() {
        // ~94% near-black, ~3.6% muddy grey-mauve transition pixels, ~1.25% orange-red, ~0.95% cyan-blue
        let mut pixels = vec![[10, 10, 12]; 8660];
        pixels.extend(vec![[128, 112, 114]; 332]); // muddy grey-mauve bleed
        // ~115 varied orange-red pixels
        for i in 0..115u8 {
            pixels.push([235 + (i % 20), 65 + (i % 25), 25 + (i % 15)]);
        }
        // ~88 varied cyan-blue pixels
        for i in 0..88u8 {
            pixels.push([20 + (i % 15), 185 + (i % 35), 225 + (i % 25)]);
        }

        let t = extract_theme_from_rgb(&pixels);
        let (h1, s1, _) = rgb_to_hsl(parse_hex(&t.accent));
        let (h2, s2, _) = rgb_to_hsl(parse_hex(&t.accent2));
        assert!(s1 >= 0.55, "expected vivid AC1, got {} (s={s1})", t.accent);
        assert!(s2 >= 0.55, "expected vivid AC2, got {} (s={s2})", t.accent2);
        assert!(
            hue_distance(h1, h2) >= 90.0,
            "expected distinct opposing hues, got AC1={} (h={h1}) AC2={} (h={h2})",
            t.accent,
            t.accent2
        );
    }

    #[test]
    fn five_color_cover_extracts_five_distinct_blob_swatches() {
        let mut pixels = vec![[10, 10, 12]; 7500];
        pixels.extend(vec![[235, 95, 30]; 420]);  // orange
        pixels.extend(vec![[25, 130, 220]; 380]); // blue
        pixels.extend(vec![[240, 210, 35]; 320]); // yellow
        pixels.extend(vec![[35, 195, 85]; 280]);  // green
        pixels.extend(vec![[220, 30, 50]; 260]);  // red

        let (t, pal) = extract_theme_with_palette_from_rgb(&pixels);
        assert_eq!(pal[0], t.accent);
        assert_eq!(pal[1], t.accent2);

        let hues: Vec<f32> = pal.iter().map(|h| rgb_to_hsl(parse_hex(h)).0).collect();
        let sats: Vec<f32> = pal.iter().map(|h| rgb_to_hsl(parse_hex(h)).1).collect();
        for (i, &s) in sats.iter().enumerate() {
            assert!(s >= 0.45, "slot {i} not vivid: {} (s={s})", pal[i]);
        }
        for i in 0..5 {
            for j in (i + 1)..5 {
                let d = hue_distance(hues[i], hues[j]);
                assert!(d >= 20.0, "slots {i} ({}) and {j} ({}) too close: {d}°", pal[i], pal[j]);
            }
        }
    }

    #[test]
    fn monochrome_and_single_hue_five_slot_palette_stays_in_family() {
        let mut mono = vec![[18, 18, 18]; 240];
        mono.extend(vec![[232, 226, 214]; 80]);
        let (_, mono_pal) = extract_theme_with_palette_from_rgb(&mono);
        for (i, hex) in mono_pal.iter().enumerate() {
            let (_, s, _) = rgb_to_hsl(parse_hex(hex));
            assert!(s <= 0.16, "mono slot {i} drifted chromatic: {hex} (s={s})");
        }

        let mut copper = vec![[16, 12, 10]; 200];
        copper.extend(vec![[182, 92, 42]; 100]);
        copper.extend(vec![[232, 220, 200]; 40]);
        let (_, copper_pal) = extract_theme_with_palette_from_rgb(&copper);
        for (i, hex) in copper_pal.iter().enumerate() {
            let (h, _, _) = rgb_to_hsl(parse_hex(hex));
            assert!(
                h <= 85.0 || h >= 330.0,
                "copper slot {i} jumped out of warm family: {hex} (h={h})"
            );
        }
    }

    #[test]
    fn currents_style_cover_picks_dominant_purple_over_small_red_sliver() {
        let mut pixels = vec![[14, 14, 18]; 3200]; // dark backdrop
        pixels.extend(vec![[108, 52, 132]; 4200]); // dominant deep purple (~282°)
        pixels.extend(vec![[235, 32, 32]; 420]);   // small vivid red sliver (~0°)
        pixels.extend(vec![[218, 178, 52]; 300]);  // gold accent (~45°)

        let (t, pal) = extract_theme_with_palette_from_rgb(&pixels);
        let (h1, _, _) = rgb_to_hsl(parse_hex(&t.accent));
        assert!(
            hue_distance(h1, 282.0) <= 25.0,
            "expected AC1 purple (~282°), got {} (h={h1})",
            t.accent
        );
        let (h2, _, _) = rgb_to_hsl(parse_hex(&t.accent2));
        assert!(
            hue_distance(h2, 0.0) <= 25.0 || hue_distance(h2, 45.0) <= 25.0,
            "expected AC2 red or gold, got {} (h={h2})",
            t.accent2
        );
        assert_eq!(pal[0], t.accent);
        assert_eq!(pal[1], t.accent2);
    }

    #[test]
    fn late_registration_style_cover_ignores_tiny_blue_glare() {
        let mut pixels = vec![[28, 18, 12]; 4000]; // dark brown backdrop
        pixels.extend(vec![[156, 98, 48]; 3600]);  // dominant warm amber/brown (~28°)
        pixels.extend(vec![[208, 152, 76]; 1200]); // warm gold highlight (~34°)
        pixels.extend(vec![[60, 145, 255]; 45]);   // tiny < 1.0% cool blue doorway glare (~214°)

        let (t, _) = extract_theme_with_palette_from_rgb(&pixels);
        let (h1, _, _) = rgb_to_hsl(parse_hex(&t.accent));
        let (h2, _, _) = rgb_to_hsl(parse_hex(&t.accent2));
        assert!(hue_distance(h1, 28.0) <= 25.0, "expected warm AC1, got {} (h={h1})", t.accent);
        assert!(
            hue_distance(h2, 214.0) > 40.0,
            "tiny blue glare hijacked AC2: {} (h={h2})",
            t.accent2
        );
    }

    #[test]
    fn monochrome_cover_stays_neutral_without_salmon_or_mint() {
        let mut pixels = vec![[18, 18, 18]; 240];
        pixels.extend(vec![[232, 226, 214]; 80]);
        let t = extract_theme_from_rgb(&pixels);
        let (_, s1, _) = rgb_to_hsl(parse_hex(&t.accent));
        let (_, s2, _) = rgb_to_hsl(parse_hex(&t.accent2));
        assert!(s1 <= 0.16, "expected low-chroma AC1, got {} (s={s1})", t.accent);
        assert!(s2 <= 0.16, "expected low-chroma AC2, got {} (s={s2})", t.accent2);
    }

    #[test]
    fn warm_copper_single_hue_cover_derives_analogous_ac2() {
        let mut pixels = vec![[16, 12, 10]; 200];
        pixels.extend(vec![[182, 92, 42]; 100]); // burnt copper / amber (~22°)
        pixels.extend(vec![[232, 220, 200]; 40]); // warm cream
        let t = extract_theme_from_rgb(&pixels);
        let (h1, _, _) = rgb_to_hsl(parse_hex(&t.accent));
        let (h2, _, _) = rgb_to_hsl(parse_hex(&t.accent2));
        assert!(h1 <= 50.0 || h1 >= 345.0, "AC1 drifted from warm copper: {} (h={h1})", t.accent);
        assert!(h2 <= 75.0 || h2 >= 340.0, "AC2 jumped away from warm family: {} (h={h2})", t.accent2);
    }
}
