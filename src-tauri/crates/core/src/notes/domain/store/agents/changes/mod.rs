//! The agents' changes to a project's cards. A call makes the changes the page makes, one by one,
//! on a draft of the book, which takes its place once every card has passed: one refused leaves
//! them all as they were, in memory and on disk.
mod checks;
mod draft;

use serde_json::json;

use super::{active, failure, lock, now, Book, KeptBook, NotesStorage, NotesStore};
use crate::notes::domain::agents::{Failure, NewTodos, Reply, TodoChange, TodoChanges};
use crate::notes::domain::Place;
use checks::{checked_changes, checked_new};
use draft::{Draft, ListRef};

/// The cards a call changed, in its order, and the list it named, if any.
struct Changed {
    list: Option<String>,
    ids: Vec<String>,
}

impl NotesStore {
    pub(super) fn create_todos(
        &self,
        storage: &dyn NotesStorage,
        book: &Book,
        new: NewTodos,
        cancelled: &dyn Fn() -> bool,
    ) -> Result<(Reply, bool), Failure> {
        checked_new(&new)?;
        let list = ListRef::given(new.list_id, new.list_name)?
            .ok_or_else(|| Failure::invalid("give listId or listName"))?;
        let place = new.place.unwrap_or(Place::Bottom);
        self.change_draft(storage, book, cancelled, |_, draft| {
            let list = draft.list(list)?;
            let mut ids = Vec::with_capacity(new.todos.len());
            for card in new.todos {
                ids.push(draft.add(card, &list)?);
            }
            draft.put(&ids, &list, place)?;
            let list = Some(list);
            Ok(Changed { list, ids })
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
        let list = ListRef::given(changes.list_id, changes.list_name)?;
        self.change_draft(storage, book, cancelled, |kept, draft| {
            for card in &changes.todos {
                self.check_revision(kept, book, card)?;
            }
            let list = list.map(|list| draft.list(list)).transpose()?;
            for card in &changes.todos {
                if let Some(edit) = &card.edit {
                    draft.edit(&card.id, edit)?;
                }
                if let Some(status) = changes.status {
                    draft.make(|notes| notes.set_status(&card.id, status, now()))?;
                }
            }
            let ids: Vec<String> = changes.todos.into_iter().map(|card| card.id).collect();
            draft.move_cards(&ids, list.as_deref(), changes.place)?;
            Ok(Changed { list, ids })
        })
    }

    /// Runs `change` on a draft of the book, given beside the book as kept, and answers with the
    /// cards once saved, and whether anything changed.
    fn change_draft(
        &self,
        storage: &dyn NotesStorage,
        book: &Book,
        cancelled: &dyn Fn() -> bool,
        change: impl FnOnce(&KeptBook, &mut Draft) -> anyhow::Result<Changed>,
    ) -> Result<(Reply, bool), Failure> {
        self.commit(
            storage,
            book,
            |kept| {
                active(cancelled)?;
                let mut draft = Draft::of(&kept.notes);
                let changed = change(kept, &mut draft)?;
                kept.notes = draft.notes;
                Ok(((changed, !draft.touched.is_empty()), draft.touched))
            },
            |kept, (changed, any)| (saved(kept, changed), any),
        )
        .map_err(failure)
    }

    /// Whether a card is as the agent read it, and in no editor.
    fn check_revision(
        &self,
        kept: &KeptBook,
        book: &Book,
        card: &TodoChange,
    ) -> Result<(), Failure> {
        let id = &card.id;
        if kept.notes.note(id).is_none() {
            return Err(Failure::Missing(id.clone()));
        }
        let edited = |(b, n): &(String, String)| b == book.key() && n == id;
        if lock(&self.edits).values().any(edited) {
            return Err(Failure::Editing(id.clone()));
        }
        let versions = kept.versions.as_ref();
        if versions.is_none_or(|v| v.revision(id) != card.revision) {
            return Err(Failure::Conflict(id.clone()));
        }
        Ok(())
    }
}

/// What a write answers: each card with the revision its next change needs.
fn saved(kept: &mut KeptBook, changed: Changed) -> Reply {
    let versions = kept.versions.get_or_insert_with(Default::default);
    let todos: Vec<_> = changed
        .ids
        .iter()
        .filter_map(|id| kept.notes.note(id))
        .map(|note| {
            json!({"id": note.id, "status": note.status, "revision": versions.revision(&note.id)})
        })
        .collect();
    let mut body = json!({ "todos": todos });
    if let Some(list) = changed.list {
        body["listId"] = list.into();
    }
    Reply::Text(body.to_string())
}
