//! The main window's commands: its page painted, or shows or hides (`desktop/application/window.rs`).

use tauri::{AppHandle, Manager};

use crate::desktop::application::note_session::{self, Session};
use crate::desktop::application::window;
use sidekyk_core::notes::domain::NotesStore;
use sidekyk_core::projects::application::Projects;

#[tauri::command]
pub(crate) fn note_page(app: AppHandle) -> String {
    app.state::<Session>().id()
}

#[tauri::command]
pub(crate) fn begin_note_edit(
    app: AppHandle,
    page: String,
    book: String,
    id: String,
) -> Option<String> {
    app.state::<Session>()
        .start(&app.state::<NotesStore>(), &page, &book, &id)
}

#[tauri::command]
pub(crate) fn end_note_edit(app: AppHandle, token: String) {
    app.state::<Session>()
        .finish(&app.state::<NotesStore>(), &token);
}

#[tauri::command]
/// The page painted its first frame: the window, created hidden, shows. Only the first call
/// counts, so a page loaded again (a crashed webview) does not show a window closed into the tray.
pub(crate) fn show_window(app: AppHandle) {
    window::painted(&app);
}

#[tauri::command]
/// The window was minimized, hidden or covered, or shows again: the page's visibility, which
/// every platform's webview keeps. Showing again answers with the id of the project on screen
/// when its files or refs changed meanwhile.
pub(crate) fn set_window_visible(app: AppHandle, visible: bool) -> Option<String> {
    // rare, and what tells whether a platform's webview reports it (docs/testing.md)
    tracing::info!(visible, "window visibility");
    note_session::visible(&app, visible);
    app.state::<Projects>().set_visible(visible)
}
