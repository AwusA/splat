use std::collections::HashMap;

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

pub fn extract_theme_from_rgb(pixels: &[[u8; 3]]) -> ThemeProfile {
    if pixels.is_empty() {
        return ThemeProfile::default();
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

    // Pick most vibrant swatch for accent.
    let accent_swatch = swatches
        .iter()
        .filter(|s| s.4 > 0.18 && s.4 < 0.88)
        .max_by(|a, b| {
            let score_a = a.3 * (a.1 as f32).ln_1p();
            let score_b = b.3 * (b.1 as f32).ln_1p();
            score_a.total_cmp(&score_b)
        })
        .copied()
        .unwrap_or(dominant);

    let accent = hsl_to_rgb(
        accent_swatch.2,
        accent_swatch.3.clamp(0.55, 0.92),
        if relative_luminance(bg) > 0.35 {
            accent_swatch.4.clamp(0.32, 0.48)
        } else {
            accent_swatch.4.clamp(0.52, 0.68)
        },
    );
    let (accent_h, accent_s, accent_l) = rgb_to_hsl(accent);

    // Pick distinct complementary swatch (>= 45° hue separation), or synthesize one.
    let accent2_candidate = swatches
        .iter()
        .filter(|s| s.3 > 0.22 && s.4 > 0.20 && s.4 < 0.86 && hue_distance(s.2, accent_h) >= 45.0)
        .max_by(|a, b| {
            let score_a = a.3 * (a.1 as f32).ln_1p();
            let score_b = b.3 * (b.1 as f32).ln_1p();
            score_a.total_cmp(&score_b)
        })
        .copied();

    let accent2 = match accent2_candidate {
        Some(sw) => hsl_to_rgb(
            sw.2,
            sw.3.clamp(0.48, 0.90),
            if relative_luminance(bg) > 0.35 {
                sw.4.clamp(0.34, 0.50)
            } else {
                sw.4.clamp(0.50, 0.66)
            },
        ),
        None => hsl_to_rgb((accent_h + 150.0) % 360.0, (accent_s * 0.85).max(0.45), accent_l),
    };

    let (font_family, energy_preset) = if avg_sat > 0.52 && avg_lum < 0.55 {
        (FontFamily::Geometric, EnergyPreset::NeonTunnel)
    } else if avg_lum > 0.65 && avg_sat < 0.30 {
        (FontFamily::Editorial, EnergyPreset::EditorialStack)
    } else {
        (FontFamily::Grotesque, EnergyPreset::PosterBlock)
    };

    ThemeProfile {
        bg: to_hex(bg),
        fg: to_hex(fg),
        accent: to_hex(accent),
        accent2: to_hex(accent2),
        font_family,
        energy_preset,
    }
}

pub fn extract_theme_from_bytes(bytes: &[u8]) -> ThemeProfile {
    let Ok(img) = image::load_from_memory(bytes) else {
        return ThemeProfile::default();
    };
    let thumb = img.resize(64, 64, FilterType::Triangle).to_rgb8();
    let pixels: Vec<[u8; 3]> = thumb.pixels().map(|p| p.0).collect();
    extract_theme_from_rgb(&pixels)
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
        let t = extract_theme_from_bytes(b"not an image");
        assert_eq!(t, ThemeProfile::default());
    }
}
