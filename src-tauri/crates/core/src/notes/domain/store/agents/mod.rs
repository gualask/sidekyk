//! Operations on one project book. No client can supply a file name or ask for an original.
mod changes;
mod pages;

use std::collections::{hash_map::RandomState, HashMap};
use std::hash::BuildHasher;

use super::{now, Book, KeptBook, Note, NotesStorage, NotesStore, Touched};
use crate::notes::domain::agents::{Failure, Operation, Outcome, Reply, Size, MAX_IMAGE};
use crate::notes::domain::book::MAX_NOTE_BYTES;
use crate::notes::domain::images::{image_file, thumb_file};
use crate::notes::domain::ImageKind;
use crate::shared::error::{user_facing_code, ReadLimitExceeded, UserFacingErrorCode};
use crate::shared::sync::lock;

/// Only books served to a client need revisions. A new random key on reload also
/// expires outstanding cursors and revisions after a failed write or a restart.
#[derive(Default)]
pub(super) struct Versions {
    key: RandomState,
    generation: u64,
    cards: HashMap<String, u64>,
}

impl Versions {
    pub(super) fn changed(&mut self, touched: &[Touched]) {
        if touched.iter().all(|t| matches!(t, Touched::State)) {
            return;
        }
        self.generation += 1;
        for change in touched {
            if let Touched::Note(id) = change {
                self.cards.insert(id.clone(), self.generation);
            }
        }
    }

    fn revision(&self, id: &str) -> String {
        format!("{:016x}", self.key.hash_one((id, self.cards.get(id))))
    }
}

/// Why a change or a reading failed: the reason it gives, else the files.
fn failure(error: anyhow::Error) -> Failure {
    if user_facing_code(&error) == Some(UserFacingErrorCode::NoteTooLong) {
        return Failure::invalid(format!(
            "a card holds at most {MAX_NOTE_BYTES} bytes of text"
        ));
    }
    error.downcast().unwrap_or(Failure::Storage)
}

fn active(cancelled: &dyn Fn() -> bool) -> Result<(), Failure> {
    if cancelled() {
        return Err(Failure::Cancelled);
    }
    Ok(())
}

struct PendingSave<'a> {
    store: &'a NotesStore,
    token: String,
}

impl Drop for PendingSave<'_> {
    fn drop(&mut self) {
        self.store.edit_finished(&self.token);
    }
}

impl NotesStore {
    pub fn pending_save(&self, book: &str, id: &str) -> Option<impl Drop + '_> {
        if book == crate::notes::domain::INBOX_BOOK {
            return None;
        }
        let token = crate::shared::id::new_id();
        self.edit_started(book, id, token.clone());
        Some(PendingSave { store: self, token })
    }

    /// Tokens outlive a book evicted after a failed save.
    pub fn edit_started(&self, book: &str, id: &str, token: String) {
        lock(&self.edits).insert(token, (book.into(), id.into()));
    }

    pub fn edit_finished(&self, token: &str) {
        lock(&self.edits).remove(token);
    }

    pub(in crate::notes) fn agent_call(
        &self,
        storage: &dyn NotesStorage,
        book: &Book,
        operation: Operation,
        cancelled: &dyn Fn() -> bool,
    ) -> Result<(Reply, bool), Failure> {
        active(cancelled)?;
        match operation {
            Operation::CreateTodos(new) => self.create_todos(storage, book, new, cancelled),
            Operation::UpdateTodos(changes) => self.update_todos(storage, book, changes, cancelled),
            Operation::GetImage {
                todo_id,
                image_id,
                size,
            } => {
                let image = self.displayed(storage, book, &todo_id, &image_id, size, cancelled)?;
                Ok((image, false))
            }
            read => {
                let page = self.page(storage, book, read, cancelled)?;
                Ok((page, false))
            }
        }
    }

    fn page(
        &self,
        storage: &dyn NotesStorage,
        book: &Book,
        read: Operation,
        cancelled: &dyn Fn() -> bool,
    ) -> Outcome {
        let Book::Project { id, name } = book else {
            return Err(Failure::Unavailable);
        };
        let mut books = lock(&self.books);
        active(cancelled)?;
        let kept = self.kept_book(&mut books, storage, book).map_err(failure)?;
        let versions = kept.versions.get_or_insert_with(Default::default);
        pages::read(&kept.notes, versions, id, name, read, cancelled)
    }

    fn displayed(
        &self,
        storage: &dyn NotesStorage,
        book: &Book,
        id: &str,
        image_id: &str,
        size: Size,
        cancelled: &dyn Fn() -> bool,
    ) -> Outcome {
        let attachment = || self.attachment(storage, book, id, image_id, size);
        let found = attachment()?;
        active(cancelled)?;
        let bytes = storage
            .read(&found.0, &found.1, MAX_IMAGE as u64)
            .map_err(|error| {
                if error.is::<ReadLimitExceeded>() {
                    Failure::TooLarge
                } else {
                    Failure::Storage
                }
            })?
            .ok_or_else(|| Failure::Missing(image_id.into()))?;
        if attachment()? != found {
            return Err(Failure::Missing(image_id.into()));
        }
        Ok(Reply::Image(found.2, bytes))
    }

    fn attachment(
        &self,
        storage: &dyn NotesStorage,
        book: &Book,
        id: &str,
        image_id: &str,
        size: Size,
    ) -> Result<(String, String, ImageKind), Failure> {
        let mut books = lock(&self.books);
        let kept = self.kept_book(&mut books, storage, book).map_err(failure)?;
        let missing = |id: &str| Failure::Missing(id.into());
        let note = kept.notes.note(id).ok_or_else(|| missing(id))?;
        let image = note.images.iter().find(|i| i.id == image_id);
        let image = image.ok_or_else(|| missing(image_id))?;
        let folder = kept.folder.clone().ok_or_else(|| missing(image_id))?;
        match size {
            Size::Full if image.bytes > MAX_IMAGE as u64 => Err(Failure::TooLarge),
            Size::Full => Ok((folder, image_file(image), image.kind)),
            Size::Preview => Ok((folder, thumb_file(image_id), ImageKind::Png)),
        }
    }
}
