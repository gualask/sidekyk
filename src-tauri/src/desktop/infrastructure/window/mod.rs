//! The main window as each system shows and hides it: macOS hides the whole app and brings the
//! window back from the Dock, elsewhere the window alone hides. The window as a compact view: its
//! frame, its opacity and its buttons, the app that was in front before it, the display under the
//! pointer or a capture's. When the window shows, resizes and hides is the session's
//! (`desktop/application/window.rs`, `desktop/application/compact_window/`).
//!
//! Frames are in points, which on macOS all displays share. Tauri gives each display's in that
//! display's pixels, and takes pixels as those of the display the window is on: between two of
//! different density a frame in pixels lands elsewhere, at another size.

#[cfg(target_os = "macos")]
mod macos;

use tauri::{
    AppHandle, LogicalPosition, LogicalRect, LogicalSize, Manager, Monitor, RunEvent, WebviewWindow,
};

#[cfg(target_os = "macos")]
pub(crate) use macos::{activate, front_app, set_buttons_hidden, set_opacity, AppId};

/// The main window's label (`tauri.conf.json`): the window the app shows, its views included.
pub(crate) const MAIN_WINDOW: &str = "main";

/// The system the app runs on, as the page reads it before its scripts
/// (`src/shared/platform/system.ts`): the one place it is decided.
pub(crate) const PLATFORM: &str = if cfg!(target_os = "macos") {
    "macos"
} else if cfg!(windows) {
    "windows"
} else {
    "linux"
};

/// The main window, once created.
pub(crate) fn main_window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window(MAIN_WINDOW)
}

/// Whether the quick note is built on this system: its global shortcut and tray item.
pub(crate) const QUICK_NOTE_BUILT: bool = cfg!(target_os = "macos");

/// A display: its room for windows, the menu bar and the Dock left out, and its pixels to a point.
#[derive(Clone, Copy, Debug)]
pub(crate) struct Display {
    pub(crate) room: LogicalRect<f64, f64>,
    pub(crate) scale: f64,
}

impl From<Monitor> for Display {
    fn from(monitor: Monitor) -> Self {
        let scale = monitor.scale_factor();
        let area = monitor.work_area();
        Self {
            room: LogicalRect {
                position: area.position.to_logical(scale),
                size: area.size.to_logical(scale),
            },
            scale,
        }
    }
}

/// The display under the pointer. Off the main thread it waits for it, as every question to the
/// window does.
#[cfg(target_os = "macos")]
pub(crate) fn display_under_pointer(app: &AppHandle) -> Option<Display> {
    let (x, y) = macos::pointer();
    app.monitor_from_point(x, y).ok()?.map(Display::from)
}

/// Elsewhere `monitor_from_point` takes the physical pixels `cursor_position` gives.
#[cfg(not(target_os = "macos"))]
pub(crate) fn display_under_pointer(app: &AppHandle) -> Option<Display> {
    let pointer = app.cursor_position().ok()?;
    app.monitor_from_point(pointer.x, pointer.y)
        .ok()?
        .map(Display::from)
}

/// The display `id`, the system's, as a capture gives it; the one under the pointer when it is
/// gone.
#[cfg(target_os = "macos")]
pub(crate) fn display_of(app: &AppHandle, id: u32) -> Option<Display> {
    let found =
        macos::display_middle(id).and_then(|(x, y)| app.monitor_from_point(x, y).ok().flatten());
    found
        .map(Display::from)
        .or_else(|| display_under_pointer(app))
}

/// Capture is not built elsewhere yet, so no display id is known: the one under the pointer.
#[cfg(not(target_os = "macos"))]
pub(crate) fn display_of(app: &AppHandle, _id: u32) -> Option<Display> {
    display_under_pointer(app)
}

/// The window's frame, as `set_frame` gives it back.
pub(crate) fn frame(window: &WebviewWindow) -> tauri::Result<LogicalRect<f64, f64>> {
    let scale = window.scale_factor()?;
    Ok(LogicalRect {
        position: window.outer_position()?.to_logical(scale),
        size: window.inner_size()?.to_logical(scale),
    })
}

/// Gives the window a size, and a place unless it stays where it is. The size is asked for again
/// once the window is on the display it goes to: AppKit holds a window on screen to its display at
/// each call, one taller cut and moved to the top (`.local/window-frames/`), and the first call has
/// the display it leaves.
pub(crate) fn set_frame(
    window: &WebviewWindow,
    size: LogicalSize<f64>,
    place: Option<LogicalPosition<f64>>,
) {
    let _ = window.set_size(size);
    if let Some(place) = place {
        let _ = window.set_position(place);
        let _ = window.set_size(size);
    }
}

/// Hides Sidekyk. macOS hides the whole app, so the app used before comes back to the front; a
/// window hidden alone would leave Sidekyk active with nothing on screen.
#[cfg(target_os = "macos")]
pub(crate) fn hide(app: &AppHandle) {
    let _ = app.hide();
}

/// Elsewhere the window hides and the system brings the next one to the front.
#[cfg(not(target_os = "macos"))]
pub(crate) fn hide(app: &AppHandle) {
    if let Some(window) = main_window(app) {
        let _ = window.hide();
    }
}

/// Shows the window and gives it the focus, minimized, hidden or behind others; on macOS the app
/// `hide` hid shows again with it.
pub(crate) fn bring_back(app: &AppHandle) {
    #[cfg(target_os = "macos")]
    let _ = app.show();
    if let Some(window) = main_window(app) {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

/// Whether the system asks for the window back: on macOS, a click on the Dock's icon while no
/// window shows. Elsewhere the tray's menu, or launching the app again, does.
#[cfg(target_os = "macos")]
pub(crate) fn asks_for_window(event: &RunEvent) -> bool {
    matches!(
        event,
        RunEvent::Reopen {
            has_visible_windows: false,
            ..
        }
    )
}

#[cfg(not(target_os = "macos"))]
pub(crate) fn asks_for_window(_event: &RunEvent) -> bool {
    false
}

// The quick note is not built elsewhere yet: nothing starts one there, so these are never reached.

#[cfg(not(target_os = "macos"))]
#[derive(Clone, Copy, Debug)]
pub(crate) struct AppId;

#[cfg(not(target_os = "macos"))]
pub(crate) fn set_opacity(_window: &WebviewWindow, _opacity: f64) {}

#[cfg(not(target_os = "macos"))]
pub(crate) fn set_buttons_hidden(_window: &WebviewWindow, _hidden: bool) {}

#[cfg(not(target_os = "macos"))]
pub(crate) fn front_app() -> Option<AppId> {
    None
}

#[cfg(not(target_os = "macos"))]
pub(crate) fn activate(_app: AppId) -> bool {
    false
}
