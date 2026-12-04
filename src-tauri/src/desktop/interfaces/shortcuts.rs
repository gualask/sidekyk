//! The global shortcuts' entry points: what a press does, and the settings page's commands
//! (`infrastructure/global_shortcuts/` registers them on each system).

use tauri::AppHandle;

use crate::desktop::application::capture;
use crate::desktop::application::compact_window;
use crate::desktop::application::settings;
use crate::desktop::application::window;
use sidekyk_core::notes::domain::capture::CaptureInto;
use sidekyk_core::settings::domain::{GlobalShortcutStatuses, ShortcutAction};

/// A global shortcut pressed, from any app.
pub(crate) fn pressed(app: &AppHandle, action: ShortcutAction) {
    match action {
        ShortcutAction::Toggle => window::toggle(app),
        ShortcutAction::Capture => capture::capture(app, CaptureInto::Last),
        ShortcutAction::Note => compact_window::toggle_quick_note(app),
    }
}

#[tauri::command]
/// Where each global shortcut stands, from memory. Async, so off the main thread: a change of
/// the settings holds the state while the main thread registers its shortcut.
pub(crate) async fn get_global_shortcut_status(app: AppHandle) -> GlobalShortcutStatuses {
    settings::shortcut_status(&app)
}

#[tauri::command]
/// A new shortcut is being typed in the settings, or no longer is.
pub(crate) fn set_shortcut_recording(app: AppHandle, recording: bool) {
    settings::set_shortcut_recording(&app, recording);
}
