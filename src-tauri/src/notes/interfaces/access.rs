//! How the notes' commands reach the notes: through the core's ports whose adapters `bootstrap`
//! chose, a book's notes once the book is known.

use tauri::{AppHandle, Manager};

use crate::shared::interfaces::blocking::blocking;
use sidekyk_core::notes::application::{ExportFiles, Notes};
use sidekyk_core::notes::domain::{Book, GivenFiles, NotesStorage, NotesStore};
use sidekyk_core::projects::application::Projects;
use sidekyk_core::shared::error::AppError;

/// What the commands reach through the core's ports, each adapter chosen by `bootstrap`.
pub(crate) struct Ports {
    /// Where the notes are kept.
    pub(crate) notes: Box<dyn NotesStorage>,
    /// Files of this host given to a note.
    pub(crate) given: Box<dyn GivenFiles>,
    /// Files of this host an export writes.
    pub(crate) export: Box<dyn ExportFiles>,
}

pub(crate) fn ports(app: &AppHandle) -> &Ports {
    app.state::<Ports>().inner()
}

/// The notes of the list's books, as the app keeps them.
pub(crate) fn notes(app: &AppHandle) -> Notes<'_> {
    Notes::new(
        app.state::<Projects>().inner(),
        app.state::<NotesStore>().inner(),
        &*ports(app).notes,
    )
}

/// Runs `work` with the notes and where they are kept, off the async runtime.
pub(crate) async fn with_store<T: Send + 'static>(
    command: &'static str,
    app: AppHandle,
    work: impl FnOnce(&AppHandle, &NotesStore, &dyn NotesStorage) -> anyhow::Result<T> + Send + 'static,
) -> Result<T, AppError> {
    blocking(command, app, move |app| {
        work(app, &app.state::<NotesStore>(), &*ports(app).notes)
    })
    .await
}

/// Runs `work` on a book's notes, once the book is known.
pub(crate) async fn with_notes<T: Send + 'static>(
    command: &'static str,
    app: AppHandle,
    book: String,
    work: impl FnOnce(&NotesStore, &dyn NotesStorage, &Book) -> anyhow::Result<T> + Send + 'static,
) -> Result<T, AppError> {
    with_store(command, app, move |app, store, files| {
        work(store, files, &notes(app).book(&book)?)
    })
    .await
}
