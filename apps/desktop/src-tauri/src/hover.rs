//! Watches the mouse and reads the text under it with Windows UI Automation.
//!
//! When the mouse rests (DWELL) on a spot, we ask UI Automation for the element
//! under the cursor, find one that supports the Text pattern (Word, Notepad,
//! Outlook, PDF readers, many others), take ~20 characters starting at the
//! cursor and send them to the popup page as a "hover" event.
//!
//! Browsers are skipped: the Chirami browser extension handles those.

pub use imp::*;

#[cfg(windows)]
mod imp {
    use std::collections::HashMap;
    use std::ffi::c_void;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::Arc;
    use std::thread;
    use std::time::{Duration, Instant};

    use raw_window_handle::{HasWindowHandle, RawWindowHandle};
    use tauri::{AppHandle, Emitter, WebviewWindow};
    use windows::core::PWSTR;
    use windows::Win32::Foundation::{CloseHandle, HWND, POINT, RECT};
    use windows::Win32::Graphics::Gdi::{
        GetMonitorInfoW, MonitorFromPoint, MONITORINFO, MONITOR_DEFAULTTONEAREST,
    };
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED,
    };
    use windows::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
        PROCESS_QUERY_LIMITED_INFORMATION,
    };
    use windows::Win32::UI::Accessibility::{
        CUIAutomation, IUIAutomation, IUIAutomationElement, IUIAutomationTextPattern,
        IUIAutomationTreeWalker, TextPatternRangeEndpoint_End, TextUnit_Character,
        UIA_TextPatternId,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        GetCursorPos, GetWindowLongPtrW, SetWindowLongPtrW, SetWindowPos, ShowWindow,
        GWL_EXSTYLE, HWND_TOPMOST, SWP_NOACTIVATE, SWP_SHOWWINDOW, SW_HIDE,
        WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW,
    };

    use crate::HoverPayload;

    /// How long the mouse must rest before we look up.
    const DWELL: Duration = Duration::from_millis(250);
    const POLL: Duration = Duration::from_millis(40);
    /// Characters to read after the cursor (the lookup uses up to 16).
    const MAX_CHARS: i32 = 20;
    /// Moving less than this (px) keeps the popup open.
    const JITTER: i32 = 4;
    /// The browser extension handles these.
    const SKIP_PROCESSES: &[&str] = &[
        "chrome.exe",
        "msedge.exe",
        "firefox.exe",
        "brave.exe",
        "opera.exe",
        "vivaldi.exe",
    ];

    pub fn start(app: AppHandle, enabled: Arc<AtomicBool>) {
        thread::spawn(move || unsafe {
            // UI Automation is COM; it needs COM initialised on this thread.
            if CoInitializeEx(None, COINIT_MULTITHREADED).is_err() {
                eprintln!("Chirami: CoInitializeEx failed");
                return;
            }
            let automation: IUIAutomation =
                match CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER) {
                    Ok(a) => a,
                    Err(e) => {
                        eprintln!("Chirami: cannot create UI Automation: {e}");
                        return;
                    }
                };
            let walker = automation.ControlViewWalker().ok();
            let own_pid = std::process::id();
            let mut skip_cache: HashMap<u32, bool> = HashMap::new();

            let mut last = POINT::default();
            let mut still_since = Instant::now();
            let mut looked_up_at: Option<POINT> = None;
            let mut shown = false;

            loop {
                thread::sleep(POLL);

                if !enabled.load(Ordering::Relaxed) {
                    if shown {
                        let _ = app.emit_to("popup", "hide", ());
                        shown = false;
                    }
                    continue;
                }

                let mut pt = POINT::default();
                if GetCursorPos(&mut pt).is_err() {
                    continue;
                }

                if pt.x != last.x || pt.y != last.y {
                    // The mouse moved. Hide the popup if it moved away from the word.
                    let moved_away = looked_up_at
                        .map_or(true, |p| (p.x - pt.x).abs() > JITTER || (p.y - pt.y).abs() > JITTER);
                    if moved_away {
                        if shown {
                            let _ = app.emit_to("popup", "hide", ());
                            shown = false;
                        }
                        looked_up_at = None;
                    }
                    last = pt;
                    still_since = Instant::now();
                    continue;
                }

                if looked_up_at.is_some() || still_since.elapsed() < DWELL {
                    continue;
                }
                looked_up_at = Some(pt);

                if let Some(text) = text_at(&automation, walker.as_ref(), pt, own_pid, &mut skip_cache) {
                    if starts_with_japanese(&text) {
                        let _ = app.emit_to("popup", "hover", HoverPayload { text, x: pt.x, y: pt.y });
                        shown = true;
                    }
                }
            }
        });
    }

    /// Text under the cursor, or None.
    unsafe fn text_at(
        automation: &IUIAutomation,
        walker: Option<&IUIAutomationTreeWalker>,
        pt: POINT,
        own_pid: u32,
        skip_cache: &mut HashMap<u32, bool>,
    ) -> Option<String> {
        let mut element: IUIAutomationElement = automation.ElementFromPoint(pt).ok()?;
        let pid = element.CurrentProcessId().ok()? as u32;
        if pid == own_pid {
            return None;
        }
        let skip = *skip_cache.entry(pid).or_insert_with(|| is_skipped_process(pid));
        if skip {
            return None;
        }

        // The element under the cursor (e.g. a text run) may not support the
        // Text pattern itself; its container (the document) usually does.
        for _ in 0..6 {
            if let Ok(pattern) = element.GetCurrentPatternAs::<IUIAutomationTextPattern>(UIA_TextPatternId) {
                if let Ok(range) = pattern.RangeFromPoint(pt) {
                    if range.ExpandToEnclosingUnit(TextUnit_Character).is_ok() {
                        let _ = range.MoveEndpointByUnit(
                            TextPatternRangeEndpoint_End,
                            TextUnit_Character,
                            MAX_CHARS - 1,
                        );
                        if let Ok(text) = range.GetText(MAX_CHARS * 2) {
                            let text = text.to_string();
                            if !text.trim().is_empty() {
                                return Some(text);
                            }
                        }
                    }
                }
            }
            element = walker?.GetParentElement(&element).ok()?;
        }
        None
    }

    fn is_skipped_process(pid: u32) -> bool {
        process_name(pid).is_some_and(|name| SKIP_PROCESSES.contains(&name.as_str()))
    }

    fn process_name(pid: u32) -> Option<String> {
        unsafe {
            let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
            let mut buf = [0u16; 520];
            let mut len = buf.len() as u32;
            let result =
                QueryFullProcessImageNameW(handle, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut len);
            let _ = CloseHandle(handle);
            result.ok()?;
            let path = String::from_utf16_lossy(&buf[..len as usize]);
            path.rsplit('\\').next().map(|s| s.to_ascii_lowercase())
        }
    }

    fn starts_with_japanese(text: &str) -> bool {
        text.chars().next().is_some_and(|c| {
            matches!(c as u32,
                0x3005..=0x3007   // 々〆〇
                | 0x3040..=0x30FF // hiragana, katakana
                | 0x3400..=0x4DBF // CJK ext A
                | 0x4E00..=0x9FFF // CJK
                | 0xF900..=0xFAFF // CJK compatibility
                | 0xFF66..=0xFF9F // half-width katakana
            )
        })
    }

    // ---- Popup window ------------------------------------------------------------

    fn hwnd_of(window: &WebviewWindow) -> Option<HWND> {
        match window.window_handle().ok()?.as_raw() {
            RawWindowHandle::Win32(h) => Some(HWND(h.hwnd.get() as *mut c_void)),
            _ => None,
        }
    }

    /// The popup must never take focus from the app being read, and must let
    /// the mouse pass through it.
    pub fn prepare_popup(window: &WebviewWindow) {
        let _ = window.set_ignore_cursor_events(true);
        if let Some(hwnd) = hwnd_of(window) {
            unsafe {
                let style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
                SetWindowLongPtrW(
                    hwnd,
                    GWL_EXSTYLE,
                    style | WS_EX_NOACTIVATE.0 as isize | WS_EX_TOOLWINDOW.0 as isize,
                );
            }
        }
    }

    /// Shows the popup below-right of the mouse (or above, if there is more room
    /// there), kept inside the monitor's work area. Sizes are physical pixels.
    pub fn show_popup(window: &WebviewWindow, x: i32, y: i32, width: i32, height: i32) {
        let Some(hwnd) = hwnd_of(window) else { return };
        unsafe {
            let monitor = MonitorFromPoint(POINT { x, y }, MONITOR_DEFAULTTONEAREST);
            let mut info = MONITORINFO {
                cbSize: std::mem::size_of::<MONITORINFO>() as u32,
                ..Default::default()
            };
            let area = if GetMonitorInfoW(monitor, &mut info).as_bool() {
                info.rcWork
            } else {
                RECT { left: 0, top: 0, right: 1920, bottom: 1080 }
            };

            let gap = 20;
            let mut left = x + 10;
            if left + width > area.right {
                left = (area.right - width).max(area.left);
            }
            let below = area.bottom - (y + gap);
            let above = (y - gap) - area.top;
            let (top, h) = if height <= below || below >= above {
                (y + gap, height.min(below))
            } else {
                let h = height.min(above);
                (y - gap - h, h)
            };

            let _ = SetWindowPos(
                hwnd,
                Some(HWND_TOPMOST),
                left,
                top,
                width,
                h,
                SWP_NOACTIVATE | SWP_SHOWWINDOW,
            );
        }
    }

    pub fn hide_popup(window: &WebviewWindow) {
        if let Some(hwnd) = hwnd_of(window) {
            unsafe {
                let _ = ShowWindow(hwnd, SW_HIDE);
            }
        }
    }
}

/// Chirami desktop is Windows-only for now; these stubs let it compile elsewhere.
#[cfg(not(windows))]
mod imp {
    use std::sync::atomic::AtomicBool;
    use std::sync::Arc;
    use tauri::{AppHandle, WebviewWindow};

    pub fn start(_app: AppHandle, _enabled: Arc<AtomicBool>) {}
    pub fn prepare_popup(_window: &WebviewWindow) {}
    pub fn show_popup(_window: &WebviewWindow, _x: i32, _y: i32, _width: i32, _height: i32) {}
    pub fn hide_popup(_window: &WebviewWindow) {}
}
