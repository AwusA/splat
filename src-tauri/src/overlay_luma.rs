use serde::Serialize;

pub const BRIGHT_ON_THRESHOLD: f32 = 0.62;
pub const BRIGHT_OFF_THRESHOLD: f32 = 0.48;

#[derive(Serialize, Clone, Copy, Debug)]
#[serde(rename_all = "camelCase")]
pub struct OverlayBackdropLuminance {
    pub is_bright: bool,
    pub luma: f32,
}

#[derive(Clone, Copy, Debug, Default)]
pub struct LumaHysteresis {
    is_bright: bool,
    initialized: bool,
}

impl LumaHysteresis {
    pub fn new() -> Self {
        Self::default()
    }

    /// Returns `Some(is_bright)` on the first sample or when polarity flips; `None` otherwise.
    pub fn update(&mut self, luma: f32) -> Option<bool> {
        let clamped = luma.clamp(0.0, 1.0);
        if !self.initialized {
            self.initialized = true;
            self.is_bright = clamped > BRIGHT_ON_THRESHOLD;
            return Some(self.is_bright);
        }

        if !self.is_bright && clamped > BRIGHT_ON_THRESHOLD {
            self.is_bright = true;
            return Some(true);
        }
        if self.is_bright && clamped < BRIGHT_OFF_THRESHOLD {
            self.is_bright = false;
            return Some(false);
        }
        None
    }

    pub fn reset(&mut self) {
        self.is_bright = false;
        self.initialized = false;
    }
}

/// Computes average Rec. 709 luminance in [0.0, 1.0] across 4-byte BGRA pixels.
pub fn average_bgra_luminance(bgra: &[u8]) -> f32 {
    let pixel_count = bgra.len() / 4;
    if pixel_count == 0 {
        return 0.0;
    }

    let mut sum = 0.0f64;
    for px in bgra.chunks_exact(4) {
        let b = px[0] as f64;
        let g = px[1] as f64;
        let r = px[2] as f64;
        sum += (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255.0;
    }
    (sum / pixel_count as f64).clamp(0.0, 1.0) as f32
}

#[cfg(target_os = "windows")]
pub fn exclude_window_from_capture(win: &tauri::WebviewWindow) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{
        SetWindowDisplayAffinity, WDA_EXCLUDEFROMCAPTURE,
    };

    let Ok(raw_hwnd) = win.hwnd() else {
        eprintln!("[overlay-luma] could not read overlay HWND");
        return;
    };
    let hwnd = HWND(raw_hwnd.0 as *mut _);
    unsafe {
        if let Err(e) = SetWindowDisplayAffinity(hwnd, WDA_EXCLUDEFROMCAPTURE) {
            eprintln!("[overlay-luma] SetWindowDisplayAffinity failed: {e}");
        }
    }
}

#[cfg(not(target_os = "windows"))]
pub fn exclude_window_from_capture(_win: &tauri::WebviewWindow) {}

#[cfg(target_os = "windows")]
pub fn sample_region_luminance(x: i32, y: i32, width: i32, height: i32) -> Option<f32> {
    use std::ffi::c_void;
    use windows::Win32::Foundation::HWND;
    use windows::Win32::Graphics::Gdi::{
        CreateCompatibleDC, CreateDIBSection, DeleteDC, DeleteObject, GetDC, ReleaseDC,
        SelectObject, SetStretchBltMode, StretchBlt, BITMAPINFO, BITMAPINFOHEADER, BI_RGB,
        COLORONCOLOR, DIB_RGB_COLORS, SRCCOPY,
    };

    if width <= 0 || height <= 0 {
        return None;
    }

    const SAMPLE_W: i32 = 32;
    const SAMPLE_H: i32 = 12;

    unsafe {
        let screen_dc = GetDC(HWND(std::ptr::null_mut()));
        if screen_dc.is_invalid() {
            return None;
        }

        let mem_dc = CreateCompatibleDC(screen_dc);
        if mem_dc.is_invalid() {
            ReleaseDC(HWND(std::ptr::null_mut()), screen_dc);
            return None;
        }

        let bmi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: SAMPLE_W,
                biHeight: -SAMPLE_H, // top-down DIB
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        };

        let mut bits: *mut c_void = std::ptr::null_mut();
        let Ok(dib) = CreateDIBSection(mem_dc, &bmi, DIB_RGB_COLORS, &mut bits, None, 0) else {
            let _ = DeleteDC(mem_dc);
            ReleaseDC(HWND(std::ptr::null_mut()), screen_dc);
            return None;
        };

        if dib.is_invalid() || bits.is_null() {
            if !dib.is_invalid() {
                let _ = DeleteObject(dib);
            }
            let _ = DeleteDC(mem_dc);
            ReleaseDC(HWND(std::ptr::null_mut()), screen_dc);
            return None;
        }

        let old_obj = SelectObject(mem_dc, dib);
        let _ = SetStretchBltMode(mem_dc, COLORONCOLOR);
        let blt_ok = StretchBlt(
            mem_dc, 0, 0, SAMPLE_W, SAMPLE_H, screen_dc, x, y, width, height, SRCCOPY,
        )
        .as_bool();

        let result = if blt_ok {
            let byte_len = (SAMPLE_W * SAMPLE_H * 4) as usize;
            let slice = std::slice::from_raw_parts(bits as *const u8, byte_len);
            Some(average_bgra_luminance(slice))
        } else {
            None
        };

        SelectObject(mem_dc, old_obj);
        let _ = DeleteObject(dib);
        let _ = DeleteDC(mem_dc);
        ReleaseDC(HWND(std::ptr::null_mut()), screen_dc);

        result
    }
}

#[cfg(not(target_os = "windows"))]
pub fn sample_region_luminance(_x: i32, _y: i32, _width: i32, _height: i32) -> Option<f32> {
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn average_luminance_handles_extremes_and_empty() {
        assert_eq!(average_bgra_luminance(&[]), 0.0);

        let black = [0u8, 0, 0, 255, 0, 0, 0, 255];
        assert!((average_bgra_luminance(&black) - 0.0).abs() < 1e-5);

        let white = [255u8, 255, 255, 255, 255, 255, 255, 255];
        assert!((average_bgra_luminance(&white) - 1.0).abs() < 1e-5);

        // BGRA mid-grey (128, 128, 128)
        let grey = [128u8, 128, 128, 255];
        let expected = 128.0 / 255.0;
        assert!((average_bgra_luminance(&grey) - expected).abs() < 1e-4);
    }

    #[test]
    fn hysteresis_flips_cleanly_without_flicker() {
        let mut h = LumaHysteresis::new();
        // Initial emit below threshold -> false
        assert_eq!(h.update(0.30), Some(false));
        // Still below bright-on threshold
        assert_eq!(h.update(0.60), None);
        // Cross above 0.62 -> true
        assert_eq!(h.update(0.65), Some(true));
        // Hold inside [0.48, 0.62]
        assert_eq!(h.update(0.55), None);
        assert_eq!(h.update(0.49), None);
        // Drop below 0.48 -> false
        assert_eq!(h.update(0.45), Some(false));
        // Reset forces fresh initial emit
        h.reset();
        assert_eq!(h.update(0.75), Some(true));
    }
}
