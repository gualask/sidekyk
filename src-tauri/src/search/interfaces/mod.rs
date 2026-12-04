//! The command palette's search command.

use tauri::ipc::Channel;
use tauri::Manager;

use crate::notes::interfaces::access::ports;
use crate::project_folder::interfaces::reading::reading;
use crate::shared::interfaces::blocking::blocking;
use sidekyk_core::notes::domain::NotesStore;
use sidekyk_core::project_folder::domain::search::{ContentEnd, ContentFile, FileMatches};
use sidekyk_core::projects::application::Projects;
use sidekyk_core::search::application as palette;
use sidekyk_core::search::domain::{self as search, SearchRequest, SearchResults};
use sidekyk_core::shared::error::AppError;

#[tauri::command]
/// What was typed in the palette, ranked against the projects and the note lists and notes of the
/// Inbox and every project at all projects, or the panels and the files, note lists and notes of
/// the project on screen. Git runs only to list the files, when its tree is not read yet; the
/// notes are read from disk only when not already in memory.
pub(crate) async fn search(
    app: tauri::AppHandle,
    request: SearchRequest,
) -> Result<SearchResults, AppError> {
    blocking("search", app, move |app| {
        Ok(palette::search(
            &app.state::<Projects>(),
            &app.state::<NotesStore>(),
            &*ports(app).notes,
            &request,
        ))
    })
    .await
}

#[tauri::command]
/// The lines of a project's folder's files where `query` is, sent through `on_files` as they are found
/// (`⌘F`); a newer search stops this one. A stopped WSL distro is not started for it.
pub(crate) async fn search_contents(
    app: tauri::AppHandle,
    folder_id: String,
    query: String,
    on_files: Channel<Vec<ContentFile>>,
) -> Result<ContentEnd, AppError> {
    reading("search_contents", app, move |reads| {
        reads.search_contents(&folder_id, &query, &|files| {
            // the page went away: nothing left to stop
            let _ = on_files.send(files);
        })
    })
    .await
}

#[tauri::command]
/// The files of a project's folder that match `query` best, as the palette ranks them: what a
/// note's `@` suggests. Nothing for an empty query, nor while the folder's WSL distro is stopped.
pub(crate) async fn search_files(
    app: tauri::AppHandle,
    folder_id: String,
    query: String,
) -> Result<FileMatches, AppError> {
    if query.is_empty() {
        return Ok(FileMatches::default());
    }
    reading("search_files", app, move |reads| {
        Ok(search::note_files(reads.search_files(&folder_id, &query)?))
    })
    .await
}

#[tauri::command]
/// Stops the search in contents going on: one no longer wanted (the text changed, the palette went
/// back to names or closed).
pub(crate) fn stop_content_search(projects: tauri::State<'_, Projects>) {
    projects.stop_content_search();
}

#[tauri::command]
/// The names that match `query`, best first, by their index, as the palette ranks projects: the
/// pickers' (`docs/features/search.md`, `rank_names`). A few names, ranked at once on the async
/// runtime.
pub(crate) async fn rank_names(query: String, names: Vec<String>) -> Vec<usize> {
    let names: Vec<&str> = names.iter().map(String::as_str).collect();
    search::rank_names(&query, &names)
}
