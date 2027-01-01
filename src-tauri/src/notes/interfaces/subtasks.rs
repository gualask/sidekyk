//! The commands of the sub-tasks. Each answers with the notes it changed, as they are then: one
//! that went is not among them.

use crate::notes::interfaces::access::with_notes;
use sidekyk_core::notes::domain::{Note, NoteStatus, Subtask, SubtaskStatus};
use sidekyk_core::shared::error::AppError;

#[tauri::command]
/// Adds a sub-task to do below those of a note.
pub(crate) async fn add_subtask(
    app: tauri::AppHandle,
    book: String,
    note: String,
    text: String,
) -> Result<Vec<Note>, AppError> {
    with_notes("add_subtask", app, book, move |store, files, book| {
        store.add_subtask(files, book, &note, text)
    })
    .await
}

#[tauri::command]
pub(crate) async fn set_subtask_status(
    app: tauri::AppHandle,
    book: String,
    note: String,
    id: String,
    status: SubtaskStatus,
) -> Result<Vec<Note>, AppError> {
    with_notes(
        "set_subtask_status",
        app,
        book,
        move |store, files, book| store.set_subtask_status(files, book, &note, &id, status),
    )
    .await
}

#[tauri::command]
/// Puts a sub-task of `note` in `into`, that note or another, right after its sub-task `after`, or
/// on top.
pub(crate) async fn place_subtask(
    app: tauri::AppHandle,
    book: String,
    note: String,
    id: String,
    into: String,
    after: Option<String>,
) -> Result<Vec<Note>, AppError> {
    with_notes("place_subtask", app, book, move |store, files, book| {
        store.place_subtask(files, book, &note, &id, &into, after.as_deref())
    })
    .await
}

#[tauri::command]
/// Makes a note the last sub-task of another; `restore_note` with the note as it was undoes it.
pub(crate) async fn nest_note(
    app: tauri::AppHandle,
    book: String,
    id: String,
    into: String,
) -> Result<Vec<Note>, AppError> {
    with_notes("nest_note", app, book, move |store, files, book| {
        store.nest_note(files, book, &id, &into)
    })
    .await
}

#[tauri::command]
/// Makes a sub-task of `note` a note begun with `status`, right after the note `after`, or on top.
pub(crate) async fn take_subtask_out(
    app: tauri::AppHandle,
    book: String,
    note: String,
    id: String,
    status: NoteStatus,
    after: Option<String>,
) -> Result<Vec<Note>, AppError> {
    with_notes("take_subtask_out", app, book, move |store, files, book| {
        store.take_subtask_out(files, book, &note, &id, status, after.as_deref())
    })
    .await
}

#[tauri::command]
pub(crate) async fn delete_subtask(
    app: tauri::AppHandle,
    book: String,
    note: String,
    id: String,
) -> Result<Vec<Note>, AppError> {
    with_notes("delete_subtask", app, book, move |store, files, book| {
        store.delete_subtask(files, book, &note, &id)
    })
    .await
}

#[tauri::command]
/// Puts a sub-task of `note` that was deleted, or made a note, back at `index` among those there
/// by then (undo).
pub(crate) async fn restore_subtask(
    app: tauri::AppHandle,
    book: String,
    note: String,
    was: Subtask,
    index: usize,
) -> Result<Vec<Note>, AppError> {
    with_notes("restore_subtask", app, book, move |store, files, book| {
        store.restore_subtask(files, book, &note, was, index)
    })
    .await
}
