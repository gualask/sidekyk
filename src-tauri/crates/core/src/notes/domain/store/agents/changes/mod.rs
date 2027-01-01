//! The agents' changes to a project's cards. A call makes the changes the page makes, one by one,
//! on a draft of the book, which takes its place once every card has passed: one refused leaves
//! them all as they were, in memory and on disk.
mod checks;
mod draft;

use serde_json::{json, Value};

use super::{active, card_of, failure, lock, Book, KeptBook, Note, NotesStorage, NotesStore};
use crate::notes::domain::agents::{Failure, NewTodos, Reply, TodoChanges, MAX_ANSWERED};
use crate::notes::domain::book::{NoteBook, Touched};
use crate::notes::domain::{Place, Subtask};
use checks::{checked_changes, checked_new};
use draft::Draft;

impl NotesStore {
    pub(super) fn create_todos(
        &self,
        storage: &dyn NotesStorage,
        book: &Book,
        new: NewTodos,
        cancelled: &dyn Fn() -> bool,
    ) -> Result<(Reply, bool), Failure> {
        checked_new(&new)?;
        let place = new.place.unwrap_or(Place::Bottom);
        self.change_draft(storage, book, cancelled, |_, draft| {
            let mut ids = Vec::with_capacity(new.todos.len());
            for card in new.todos {
                ids.push(draft.add(card)?);
            }
            draft.put(&ids, place)?;
            Ok(ids)
        })
    }

    pub(super) fn update_todos(
        &self,
        storage: &dyn NotesStorage,
        book: &Book,
        changes: TodoChanges,
        cancelled: &dyn Fn() -> bool,
    ) -> Result<(Reply, bool), Failure> {
        checked_changes(&changes)?;
        self.change_draft(storage, book, cancelled, |kept, draft| {
            for card in &changes.todos {
                self.check_revision(kept, book, &card.id, &card.revision)?;
            }
            if let Some(into) = &changes.into {
                self.check_editor(kept, book, into)?;
            }
            let ids: Vec<String> = changes.todos.iter().map(|card| card.id.clone()).collect();
            // before a sub-task is taken out of a card, which goes below it
            if let Some(place) = changes.place {
                draft.put(&ids, place)?;
            }
            let mut left = Vec::with_capacity(ids.len());
            for card in changes.todos {
                left.extend(draft.change(card, changes.status)?);
            }
            if let Some(into) = changes.into {
                draft.nest(&ids, &into)?;
                left.push(into);
            }
            // What receives is written first: of the cards of the call each can only give, a
            // sub-task or itself.
            let gives = |t: &Touched| ids.iter().any(|id| id == t.id());
            draft.touched.sort_by_key(gives);
            Ok(left)
        })
    }

    /// Runs `change` on a draft of the book, given beside the book as kept, and answers with the
    /// cards of the ids it gives once saved, and whether anything changed.
    fn change_draft(
        &self,
        storage: &dyn NotesStorage,
        book: &Book,
        cancelled: &dyn Fn() -> bool,
        change: impl FnOnce(&KeptBook, &mut Draft) -> anyhow::Result<Vec<String>>,
    ) -> Result<(Reply, bool), Failure> {
        self.commit(
            storage,
            book,
            |kept| {
                active(cancelled)?;
                let mut draft = Draft::of(&kept.notes);
                let ids = change(kept, &mut draft)?;
                check_answer(&draft.notes, &ids)?;
                kept.notes = draft.notes;
                Ok(((ids, !draft.touched.is_empty()), draft.touched))
            },
            |kept, (ids, changed)| (saved(kept, &ids), changed),
        )
        .map_err(failure)
    }

    /// Whether a card is as the agent read it, and in no editor.
    fn check_revision(
        &self,
        kept: &KeptBook,
        book: &Book,
        id: &str,
        revision: &str,
    ) -> Result<(), Failure> {
        self.check_editor(kept, book, id)?;
        let versions = kept.versions.as_ref();
        if versions.is_none_or(|v| v.revision(id) != revision) {
            return Err(Failure::Conflict(id.into()));
        }
        Ok(())
    }

    /// Whether a card is there, and in no editor.
    fn check_editor(&self, kept: &KeptBook, book: &Book, id: &str) -> Result<(), Failure> {
        card_of(&kept.notes, id)?;
        let edited = |(b, n): &(String, String)| b == book.key() && n == id;
        if lock(&self.edits).values().any(edited) {
            return Err(Failure::Editing(id.into()));
        }
        Ok(())
    }
}

/// The cards of these ids that are still there.
fn cards<'a>(notes: &'a NoteBook, ids: &'a [String]) -> impl Iterator<Item = &'a Note> {
    ids.iter().filter_map(|id| notes.note(id))
}

/// Refuses, before it is saved, a change whose answer is longer than a reply.
fn check_answer(notes: &NoteBook, ids: &[String]) -> Result<(), Failure> {
    let answered: usize = cards(notes, ids).map(|card| 1 + card.subtasks.len()).sum();
    if answered <= MAX_ANSWERED {
        return Ok(());
    }
    Err(Failure::invalid(format!(
        "the cards of a call with all their sub-tasks are at most {MAX_ANSWERED}, change fewer \
         cards"
    )))
}

/// What a write answers: each card with the revision its next change needs, and its sub-tasks.
fn saved(kept: &mut KeptBook, ids: &[String]) -> Reply {
    let versions = kept.versions.get_or_insert_with(Default::default);
    let told = |s: &Subtask| json!({"id": s.id, "status": s.status});
    let todo = |card: &Note| {
        let revision = versions.revision(&card.id);
        let mut todo = json!({"id": card.id, "status": card.status(), "revision": revision});
        if !card.subtasks.is_empty() {
            todo["subtasks"] = card.subtasks.iter().map(told).collect();
        }
        todo
    };
    let todos: Value = cards(&kept.notes, ids).map(todo).collect();
    Reply::Text(json!({ "todos": todos }).to_string())
}
