//! Operations on one project book. No client can supply a file name or ask for an original.
mod pages;

use std::collections::{hash_map::RandomState, HashMap};
use std::hash::BuildHasher;

use super::{Book, KeptBook, Note, NotesStorage, NotesStore, Touched};
use crate::notes::domain::agents::{Failure, Operation, Outcome, Reply, Size, MAX_IMAGE};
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

fn saved(kept: &mut KeptBook, note: Note, changed: bool) -> (Reply, bool) {
    let revision = kept
        .versions
        .get_or_insert_with(Default::default)
        .revision(&note.id);
    let result =
        serde_json::json!({"id": note.id, "done": note.done.is_some(), "revision":revision});
    (Reply::Text(result.to_string()), changed)
}

fn failure(error: anyhow::Error) -> Failure {
    if let Some(reason) = error.downcast_ref::<Failure>() {
        return *reason;
    }
    match user_facing_code(&error) {
        Some(UserFacingErrorCode::NoteTooLong) => Failure::Invalid,
        Some(UserFacingErrorCode::NoteMissing | UserFacingErrorCode::NoteListMissing) => {
            Failure::Missing
        }
        _ => Failure::Storage,
    }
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
        project_id: &str,
        operation: Operation,
        cancelled: &dyn Fn() -> bool,
    ) -> Result<(Reply, bool), Failure> {
        active(cancelled)?;
        match operation {
            Operation::CreateTodo { list_id, text } => {
                if text.trim().is_empty() {
                    return Err(Failure::Invalid);
                }
                self.create(
                    storage,
                    book,
                    &list_id,
                    text,
                    || Ok(active(cancelled)?),
                    |kept, note| saved(kept, note, true),
                )
                .map_err(failure)
            }
            Operation::SetTodoDone { id, done, revision } => self
                .complete(
                    storage,
                    book,
                    &id,
                    done,
                    |kept| {
                        self.check_edit(kept, book, &id, &revision)?;
                        Ok(active(cancelled)?)
                    },
                    saved,
                )
                .map_err(failure),
            Operation::GetImage { id, image_id, size } => {
                let image = self.displayed(storage, book, &id, &image_id, size, cancelled)?;
                Ok((image, false))
            }
            read => {
                let page = self.page(storage, book, project_id, read, cancelled)?;
                Ok((page, false))
            }
        }
    }

    fn check_edit(
        &self,
        kept: &KeptBook,
        book: &Book,
        id: &str,
        revision: &str,
    ) -> anyhow::Result<()> {
        kept.notes.find(id)?;
        if lock(&self.edits)
            .values()
            .any(|(b, n)| b == book.key() && n == id)
        {
            return Err(Failure::Editing.into());
        }
        if kept
            .versions
            .as_ref()
            .is_none_or(|v| v.revision(id) != revision)
        {
            return Err(Failure::Conflict.into());
        }
        Ok(())
    }

    fn page(
        &self,
        storage: &dyn NotesStorage,
        book: &Book,
        project_id: &str,
        read: Operation,
        cancelled: &dyn Fn() -> bool,
    ) -> Outcome {
        let Book::Project { name, .. } = book else {
            return Err(Failure::Unavailable);
        };
        let mut books = lock(&self.books);
        active(cancelled)?;
        let kept = self.kept_book(&mut books, storage, book).map_err(failure)?;
        let versions = kept.versions.get_or_insert_with(Default::default);
        pages::read(&kept.notes, versions, project_id, name, read, cancelled)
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
            .ok_or(Failure::Missing)?;
        if bytes.len() > MAX_IMAGE {
            return Err(Failure::TooLarge);
        }
        if attachment()? != found {
            return Err(Failure::Missing);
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
        let image = kept
            .notes
            .note(id)
            .and_then(|n| n.images.iter().find(|i| i.id == image_id))
            .ok_or(Failure::Missing)?;
        let folder = kept.folder.clone().ok_or(Failure::Missing)?;
        match size {
            Size::Full if image.bytes > MAX_IMAGE as u64 => Err(Failure::TooLarge),
            Size::Full => Ok((folder, image_file(image), image.kind)),
            Size::Preview => Ok((folder, thumb_file(image_id), ImageKind::Png)),
        }
    }
}
