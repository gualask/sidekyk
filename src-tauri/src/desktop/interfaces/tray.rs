//! The tray icon's entry points: a click shows the window; the menu shows it, starts a capture or
//! opens a quick note (where they are built), or quits. While the icon is there, closing the
//! window only hides it.

use tauri::AppHandle;

use crate::desktop::application::capture;
use crate::desktop::application::compact_window;
use crate::desktop::application::window;
use sidekyk_core::notes::domain::capture::CaptureInto;

/// A click on the icon, or the menu's Show.
pub(crate) fn show(app: &AppHandle) {
    window::show(app);
}

/// The menu's Capture.
pub(crate) fn capture(app: &AppHandle) {
    capture::capture(app, CaptureInto::Last);
}

/// The menu's New Note.
pub(crate) fn note(app: &AppHandle) {
    compact_window::toggle_quick_note(app);
}

/// The menu's Quit.
pub(crate) fn quit(app: &AppHandle) {
    app.exit(0);
}
