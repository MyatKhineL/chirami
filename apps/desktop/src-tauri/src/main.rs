// No console window in release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod hover;

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use tauri::menu::{CheckMenuItem, Menu, MenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{Emitter, Manager, WebviewWindow};

/// Sent to the popup page when the mouse rests on text.
#[derive(Clone, serde::Serialize)]
pub struct HoverPayload {
    pub text: String,
    /// Mouse position in physical screen pixels
    pub x: i32,
    pub y: i32,
}

/// Called by the popup page after it has rendered a result.
#[tauri::command]
fn show_popup(window: WebviewWindow, x: i32, y: i32, width: i32, height: i32) {
    hover::show_popup(&window, x, y, width, height);
}

#[tauri::command]
fn hide_popup(window: WebviewWindow) {
    hover::hide_popup(&window);
}

fn main() {
    let enabled = Arc::new(AtomicBool::new(true));

    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![show_popup, hide_popup])
        .setup(move |app| {
            // Tray icon: ON/OFF + Quit
            let toggle = CheckMenuItem::with_id(app, "toggle", "Chirami ON", true, true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit Chirami", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&toggle, &quit])?;

            let tray_enabled = enabled.clone();
            let tray_toggle = toggle.clone();
            let mut tray = TrayIconBuilder::with_id("chirami")
                .tooltip("Chirami — hover over Japanese")
                .menu(&menu)
                .on_menu_event(move |app, event| match event.id().as_ref() {
                    "toggle" => {
                        let on = !tray_enabled.load(Ordering::Relaxed);
                        tray_enabled.store(on, Ordering::Relaxed);
                        let _ = tray_toggle.set_checked(on);
                        if !on {
                            let _ = app.emit_to("popup", "hide", ());
                        }
                    }
                    "quit" => app.exit(0),
                    _ => {}
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;

            if let Some(popup) = app.get_webview_window("popup") {
                hover::prepare_popup(&popup);
            }
            hover::start(app.handle().clone(), enabled.clone());
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Chirami");
}
