//! The notes' commands, their images' in `images.rs`, their sub-tasks' in `subtasks.rs`, their
//! images for the webview in `image_scheme.rs`. Every command names a book: the Inbox, or a project
//! of the list.

pub(crate) mod access;
pub(crate) mod image_scheme;
pub(crate) mod images;
pub(crate) mod local;
pub(crate) mod projects;
pub(crate) mod stdio;
pub(crate) mod subtasks;

use std::path::PathBuf;

use tauri::Manager;
use tauri_plugin_dialog::DialogExt;

use crate::notes::interfaces::access::{notes, ports, with_notes, with_store};
use crate::shared::interfaces::blocking::blocking;
use crate::shared::texts::{self, ExportTexts};
use sidekyk_core::notes::domain::{
    ExportWords, MovedNote, NewSubtask, Note, NotePart, NoteStatus, NotesCount, NotesStore,
};
use sidekyk_core::shared::error::AppError;

#[tauri::command]
/// Every note of a book.
pub(crate) async fn get_notes(app: tauri::AppHandle, book: String) -> Result<Vec<Note>, AppError> {
    with_notes("get_notes", app, book, |store, files, book| {
        store.notes(files, book)
    })
    .await
}

#[tauri::command]
/// Writes a new note on top of a book, with its status and its sub-tasks.
pub(crate) async fn add_note(
    app: tauri::AppHandle,
    book: String,
    text: String,
    status: NoteStatus,
    subtasks: Vec<NewSubtask>,
) -> Result<Note, AppError> {
    with_notes("add_note", app, book, move |store, files, book| {
        store.add_note(files, book, text, status, subtasks)
    })
    .await
}

#[tauri::command]
pub(crate) async fn set_note_text(
    app: tauri::AppHandle,
    book: String,
    part: NotePart,
    text: String,
) -> Result<Note, AppError> {
    // Keep an already submitted save protected through page replacement.
    let store = app.state::<NotesStore>();
    let _pending = store.inner().pending_save(&book, &part.note);
    with_notes(
        "set_note_text",
        app.clone(),
        book,
        move |store, files, book| store.set_text(files, book, &part, text),
    )
    .await
}

#[tauri::command]
/// What a note's copy puts on the clipboard: its text, then where each image is, a line each, as
/// the project's agents name it (in a WSL distro, its own path), then its sub-tasks the same way.
pub(crate) async fn copy_note(
    app: tauri::AppHandle,
    book: String,
    id: String,
) -> Result<String, AppError> {
    blocking("copy_note", app, move |app| notes(app).copy(&book, &id)).await
}

#[tauri::command]
/// Gives a note a status, begun now.
pub(crate) async fn set_note_status(
    app: tauri::AppHandle,
    book: String,
    id: String,
    status: NoteStatus,
) -> Result<Note, AppError> {
    with_notes("set_note_status", app, book, move |store, files, book| {
        store.set_note_status(files, book, &id, status)
    })
    .await
}

#[tauri::command]
/// Takes a note back to the status before the one that began at `since`, unless another came
/// after it (undo).
pub(crate) async fn undo_note_status(
    app: tauri::AppHandle,
    book: String,
    id: String,
    since: u64,
) -> Result<Note, AppError> {
    with_notes("undo_note_status", app, book, move |store, files, book| {
        store.undo_note_status(files, book, &id, since)
    })
    .await
}

#[tauri::command]
/// Puts a note right after the note `after`, or on top; the notes whose place changed.
pub(crate) async fn place_note(
    app: tauri::AppHandle,
    book: String,
    id: String,
    after: Option<String>,
) -> Result<Vec<Note>, AppError> {
    with_notes("place_note", app, book, move |store, files, book| {
        store.place_note(files, book, &id, after.as_deref())
    })
    .await
}

#[tauri::command]
/// Puts a note that was deleted, or made a sub-task, back where it was (undo); the notes changed.
pub(crate) async fn restore_note(
    app: tauri::AppHandle,
    book: String,
    was: Note,
) -> Result<Vec<Note>, AppError> {
    with_notes("restore_note", app, book, move |store, files, book| {
        store.restore_note(files, book, was)
    })
    .await
}

#[tauri::command]
pub(crate) async fn delete_note(
    app: tauri::AppHandle,
    book: String,
    id: String,
) -> Result<(), AppError> {
    with_notes("delete_note", app, book, move |store, files, book| {
        store.delete_note(files, book, &id)
    })
    .await
}

#[tauri::command]
/// Moves a note to another book, on top of it, keeping its id.
pub(crate) async fn move_note(
    app: tauri::AppHandle,
    from: String,
    id: String,
    to: String,
) -> Result<MovedNote, AppError> {
    with_store("move_note", app, move |app, store, files| {
        let (from, to) = (notes(app).book(&from)?, notes(app).book(&to)?);
        store.move_note(files, &from, &id, &to)
    })
    .await
}

#[tauri::command]
/// Puts a moved note back where it was in its book, and takes it out of the one it went to (undo).
pub(crate) async fn unmove_note(
    app: tauri::AppHandle,
    at: String,
    original: Note,
    home: String,
) -> Result<Note, AppError> {
    with_store("unmove_note", app, move |app, store, files| {
        let (at, home) = (notes(app).book(&at)?, notes(app).book(&home)?);
        store.unmove_note(files, &at, original, &home)
    })
    .await
}

#[tauri::command]
/// How many notes a book has, open and done: the open ones on a project's row, all of them what
/// removing it would delete.
pub(crate) async fn count_notes(
    app: tauri::AppHandle,
    book: String,
) -> Result<NotesCount, AppError> {
    with_notes("count_notes", app, book, |store, files, book| {
        store.count(files, book)
    })
    .await
}

#[tauri::command]
/// Asks where to save a project's notes as Markdown and writes them there; the path written, or
/// `None` when cancelled. With images, a folder: the Markdown file named after it, the images in
/// `images/` inside it. Never inside a project's folder: Sidekyk writes in none.
pub(crate) async fn export_notes(
    app: tauri::AppHandle,
    project_id: String,
) -> Result<Option<String>, AppError> {
    blocking("export_notes", app, move |app| {
        let notes = notes(app);
        let target = notes.export_target(&project_id)?;
        let texts = texts::current();
        let file_name = texts.export_file.replace("{name}", &target.name);
        let dialog = app.dialog().file().set_title(texts.export_notes);
        let dialog = if target.folder {
            dialog.set_file_name(file_name.trim_end_matches(".md"))
        } else {
            dialog
                .set_file_name(&file_name)
                .add_filter("Markdown", &["md"])
        };
        let Some(path) = dialog.blocking_save_file() else {
            return Ok(None);
        };
        let path: PathBuf = path.into_path()?;
        notes.export(
            &project_id,
            &path,
            &export_words(&texts.export),
            &*ports(app).export,
        )?;
        Ok(Some(path.to_string_lossy().into_owned()))
    })
    .await
}

fn export_words(texts: &ExportTexts) -> ExportWords {
    ExportWords {
        notes: texts.notes,
        no_notes: texts.no_notes,
        todo: texts.todo,
        in_progress: texts.in_progress,
        review: texts.review,
        done: texts.done,
        question: texts.question,
        to_confirm: texts.to_confirm,
    }
}
