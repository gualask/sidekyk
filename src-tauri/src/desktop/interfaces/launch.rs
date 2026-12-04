//! What a launch opened, as the page takes it once.

use crate::desktop::application::launch;
use sidekyk_core::projects::domain::Opened;

#[tauri::command]
/// What a folder given on the command line did, once: a project to show its panels, or a folder
/// above repositories to ask about.
pub(crate) fn take_opened(app: tauri::AppHandle) -> Option<Opened> {
    launch::take_opened(&app)
}
