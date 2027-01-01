//! Operations on one project book. No client can supply a file name or ask for an original.
mod changes;
mod pages;

use std::collections::{hash_map::RandomState, HashMap};
use std::hash::BuildHasher;

use super::{now, Book, KeptBook, Note, NotesStorage, NotesStore, Touched};
use crate::notes::domain::agents::{Failure, Operation, Outcome, Reply, Size, MAX_IMAGE};
use crate::notes::domain::book::{CannotNest, NoteBook, MAX_NOTE_BYTES, MAX_SUBTASKS};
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

/// Why a change or a reading failed: the book's refusal in an agent's words, the reason given
/// here, else the files.
fn failure(error: anyhow::Error) -> Failure {
    Failure::invalid(match (error.downcast_ref(), user_facing_code(&error)) {
        (Some(CannotNest::IntoItself(id)), _) => {
            format!("card {id} cannot go into itself, leave it out of todos")
        }
        (Some(CannotNest::HasSubtasks(id)), _) => {
            format!("card {id} has sub-tasks, so it goes into no other card")
        }
        (_, Some(UserFacingErrorCode::NoteTooLong)) => {
            format!("a card, or a sub-task, holds at most {MAX_NOTE_BYTES} bytes of text")
        }
        (_, Some(UserFacingErrorCode::TooManySubtasks)) => {
            format!("a card holds at most {MAX_SUBTASKS} sub-tasks")
        }
        _ => return error.downcast().unwrap_or(Failure::Storage),
    })
}

/// The card `id` names. A sub-task's own is answered with its card's.
fn card_of<'a>(book: &'a NoteBook, id: &str) -> Result<&'a Note, Failure> {
    if let Some(note) = book.note(id) {
        return Ok(note);
    }
    let mut notes = book.notes.iter();
    let holder = notes.find(|n| n.subtasks.iter().any(|s| s.id == id));
    Err(match holder {
        Some(card) => Failure::invalid(format!(
            "{id} is a sub-task of card {}, use its ID",
            card.id
        )),
        None => Failure::Missing(id.into()),
    })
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
        let missing = || Failure::Missing(image_id.into());
        let mut images = card_of(&kept.notes, id)?.every_image();
        let image = images.find(|i| i.id == image_id).ok_or_else(missing)?;
        let folder = kept.folder.clone().ok_or_else(missing)?;
        match size {
            Size::Full if image.bytes > MAX_IMAGE as u64 => Err(Failure::TooLarge),
            Size::Full => Ok((folder, image_file(image), image.kind)),
            Size::Preview => Ok((folder, thumb_file(image_id), ImageKind::Png)),
        }
    }
}
