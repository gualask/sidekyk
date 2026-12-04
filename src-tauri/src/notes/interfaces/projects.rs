//! The commands on a project that reach its notes: removing or merging it, which keeps the notes'
//! files and the project list consistent, and the folders holding a file a note names.

use tauri::Manager;

use crate::notes::interfaces::access::notes;
use crate::shared::interfaces::blocking::blocking;
use sidekyk_core::notes::application::note_references;
use sidekyk_core::projects::application::Projects;
use sidekyk_core::projects::domain::ProjectList;
use sidekyk_core::shared::error::AppError;

#[tauri::command]
/// Forgets a project and deletes its notes; its folder is left as it is. The notes go first:
/// if they cannot, the project stays, so nothing is left on disk without it.
pub(crate) async fn remove_project(
    app: tauri::AppHandle,
    project_id: String,
) -> Result<ProjectList, AppError> {
    blocking("remove_project", app, move |app| {
        notes(app).remove_project(&project_id)
    })
    .await
}

#[tauri::command]
/// Merges the project `from` into `into`: its folders follow `into`'s, its lists of notes move
/// into it (one whose name is taken named after `from`), and `from` goes. The notes go first:
/// if they cannot, nothing else changes.
pub(crate) async fn merge_projects(
    app: tauri::AppHandle,
    into: String,
    from: String,
) -> Result<ProjectList, AppError> {
    blocking("merge_projects", app, move |app| {
        notes(app).merge_projects(&into, &from)
    })
    .await
}

#[tauri::command]
/// The folders of a project whose tree holds the file at `path`, a note names
/// (`note_references::folders_holding`).
pub(crate) async fn folders_holding(
    app: tauri::AppHandle,
    project_id: String,
    first: Option<String>,
    path: String,
) -> Result<Vec<String>, AppError> {
    blocking("folders_holding", app, move |app| {
        note_references::folders_holding(
            &app.state::<Projects>(),
            &project_id,
            first.as_deref(),
            &path,
        )
    })
    .await
}
