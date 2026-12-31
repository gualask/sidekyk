//! The store's changes to a book's notes: adding, editing, placing, deleting and moving them,
//! giving them a status.

use super::lists::new_list_id;
use super::{now, project_only, NotesStore};
use crate::notes::domain::book::{NoteBook, Touched};
use crate::notes::domain::contracts::{
    Book, ImageTarget, ListTarget, MovedNote, Note, NoteStatus, Place,
};
use crate::notes::domain::ports::NotesStorage;
use crate::shared::id::new_id_unused;

/// A new id no note of `book` has.
pub(super) fn new_note_id(book: &NoteBook) -> String {
    new_id_unused(|id| book.note(id).is_some())
}

/// The id of the note `target` names: a new one on top of its list, written with `text`, or a
/// note there, given `text` when some. What it touched comes back too.
pub(super) fn target_note(
    book: &mut NoteBook,
    target: ImageTarget,
    text: Option<String>,
    now: u64,
) -> anyhow::Result<(String, Vec<Touched>)> {
    match target {
        ImageTarget::New { list } => {
            let id = new_note_id(book);
            let (_, touched) = book.add(id.clone(), &list, text.unwrap_or_default(), now)?;
            Ok((id, touched))
        }
        ImageTarget::Note { id } => {
            let touched = match text {
                Some(text) => book.set_text(&id, text, now)?.1,
                None => Vec::new(),
            };
            Ok((id, touched))
        }
    }
}

impl NotesStore {
    pub fn add_note(
        &self,
        storage: &dyn NotesStorage,
        book: &Book,
        list: &str,
        text: String,
    ) -> anyhow::Result<Note> {
        self.change(storage, book, |notes| {
            notes.add(new_note_id(notes), list, text, now())
        })
    }

    pub fn set_note_text(
        &self,
        storage: &dyn NotesStorage,
        book: &Book,
        id: &str,
        text: String,
    ) -> anyhow::Result<Note> {
        self.change(storage, book, |notes| notes.set_text(id, text, now()))
    }

    /// Gives a note a status begun now, or at `since`, the start it had, when an undo gives it back.
    pub fn set_note_status(
        &self,
        storage: &dyn NotesStorage,
        book: &Book,
        id: &str,
        status: NoteStatus,
        since: Option<u64>,
    ) -> anyhow::Result<Note> {
        anyhow::ensure!(book.has_statuses(), "the Inbox has no statuses");
        self.change(storage, book, |notes| {
            notes.set_status(id, status, since.unwrap_or_else(now))
        })
    }

    /// Puts a note in `list` right after its note `after`, or on top; the notes whose place
    /// changed come back.
    pub fn place_note(
        &self,
        storage: &dyn NotesStorage,
        book: &Book,
        id: &str,
        list: &str,
        after: Option<&str>,
    ) -> anyhow::Result<Vec<Note>> {
        project_only(book, "order")?;
        let place = after.map_or(Place::Top, |after| Place::After(after.into()));
        self.change(storage, book, |notes| notes.place(id, list, &place))
    }

    pub fn restore_note(
        &self,
        storage: &dyn NotesStorage,
        book: &Book,
        note: Note,
    ) -> anyhow::Result<Note> {
        self.change(storage, book, |notes| notes.restore(note))
    }

    pub fn delete_note(
        &self,
        storage: &dyn NotesStorage,
        book: &Book,
        id: &str,
    ) -> anyhow::Result<()> {
        self.change(storage, book, |notes| Ok(((), notes.delete(id)?)))
    }

    /// Moves a note to another book, or to another list of its own, keeping its id: on top of
    /// the list. It keeps its status, but in the Inbox, which has none.
    pub fn move_note(
        &self,
        storage: &dyn NotesStorage,
        from: &Book,
        id: &str,
        to: &Book,
        list: ListTarget,
    ) -> anyhow::Result<MovedNote> {
        if list != ListTarget::Open {
            project_only(to, "lists")?;
        }
        let note = if from.key() == to.key() {
            self.change(storage, from, |notes| {
                let note = entering(notes.find(id)?, to);
                notes.receive(note, list, new_list_id(notes))
            })?
        } else {
            self.exchange(storage, from, to, |giving, taking| {
                let note = entering(giving.find(id)?, to);
                let (note, took) = taking.receive(note, list, new_list_id(taking))?;
                Ok((note, giving.take_out(id), took))
            })?
        };
        Ok(MovedNote {
            to: to.key().into(),
            note,
        })
    }

    /// Puts a moved note back in the list and place `original` had in `home`, as it is by then
    /// (`sent_back`), and takes it out of `at` (undo).
    pub fn unmove_note(
        &self,
        storage: &dyn NotesStorage,
        at: &Book,
        original: Note,
        home: &Book,
    ) -> anyhow::Result<Note> {
        if at.key() == home.key() {
            return self.change(storage, home, |notes| {
                notes.restore(notes.sent_back(original, at.has_statuses()))
            });
        }
        let id = original.id.clone();
        self.exchange(storage, at, home, |giving, taking| {
            let (note, took) = taking.restore(giving.sent_back(original, at.has_statuses()))?;
            Ok((note, giving.take_out(&id), took))
        })
    }
}

/// A copy of `note` as it goes into `to`: in a book without statuses to do, as one written there.
fn entering(note: &Note, to: &Book) -> Note {
    let mut note = note.clone();
    if !to.has_statuses() {
        note.set_status(NoteStatus::Todo, now());
    }
    note
}

#[cfg(test)]
mod tests {
    use std::sync::atomic::Ordering;

    use super::super::tests::*;
    use super::*;
    use crate::notes::domain::{done_at, INBOX_BOOK};
    use crate::shared::error::{user_facing_code, UserFacingErrorCode};
    use crate::shared::id::new_id;

    #[test]
    fn a_note_moves_between_books_keeping_its_id() {
        let storage = MemoryStorage::default();
        let store = NotesStore::default();
        let general = store.notes(&storage, &shop()).unwrap().open_list;
        let note = store
            .add_note(&storage, &shop(), &general, "a".into())
            .unwrap();
        store
            .set_note_status(&storage, &shop(), &note.id, NoteStatus::Done, None)
            .unwrap();
        let inbox = store.notes(&storage, &Book::Inbox).unwrap().open_list;
        store
            .add_note(&storage, &Book::Inbox, &inbox, "b".into())
            .unwrap();

        // into the Inbox a note leaves its status, on top
        let moved = store
            .move_note(&storage, &shop(), &note.id, &Book::Inbox, ListTarget::Open)
            .unwrap();
        assert_eq!(moved.to, INBOX_BOOK);
        assert_eq!(
            (moved.note.id.as_str(), moved.note.status),
            (note.id.as_str(), NoteStatus::Todo)
        );
        assert_eq!(texts(&store, &storage, &Book::Inbox, &inbox), ["a", "b"]);
        assert!(store.notes(&storage, &shop()).unwrap().notes.is_empty());

        // into a project's new list
        let ideas = ListTarget::New {
            name: "Ideas".into(),
        };
        store
            .move_note(&storage, &Book::Inbox, &note.id, &docs(), ideas)
            .unwrap();
        let ideas = list_named(&store, &storage, &docs(), "Ideas");
        assert_eq!(texts(&store, &storage, &docs(), &ideas), ["a"]);
        assert_eq!(texts(&store, &storage, &Book::Inbox, &inbox), ["b"]);

        // between projects it keeps it
        let there = store
            .set_note_status(&storage, &docs(), &note.id, NoteStatus::ToConfirm, None)
            .unwrap();
        let moved = store
            .move_note(&storage, &docs(), &note.id, &shop(), ListTarget::Open)
            .unwrap();
        let expected = Note {
            list: general.clone(),
            position: moved.note.position,
            ..there
        };
        assert_eq!(moved.note, expected);

        // as read from the files
        let fresh = NotesStore::default();
        assert_eq!(fresh.notes(&storage, &shop()).unwrap().notes, [moved.note]);
        assert!(fresh.notes(&storage, &docs()).unwrap().notes.is_empty());
    }

    #[test]
    fn a_note_moves_into_a_list_of_another_book_named_by_id() {
        let storage = MemoryStorage::default();
        let store = NotesStore::default();
        let general = store.notes(&storage, &shop()).unwrap().open_list;
        let note = store
            .add_note(&storage, &shop(), &general, "a".into())
            .unwrap();
        let release = store.add_list(&storage, &docs(), "Release").unwrap();
        store
            .add_note(&storage, &docs(), &release.id, "b".into())
            .unwrap();

        let gone = ListTarget::List { id: new_id() };
        let error = store
            .move_note(&storage, &shop(), &note.id, &docs(), gone)
            .unwrap_err();
        assert_eq!(
            user_facing_code(&error),
            Some(UserFacingErrorCode::NoteListMissing)
        );
        assert_eq!(
            store.notes(&storage, &shop()).unwrap().notes,
            std::slice::from_ref(&note)
        );

        let into = ListTarget::List {
            id: release.id.clone(),
        };
        store
            .move_note(&storage, &shop(), &note.id, &docs(), into)
            .unwrap();
        assert_eq!(texts(&store, &storage, &docs(), &release.id), ["a", "b"]);
        assert!(store.notes(&storage, &shop()).unwrap().notes.is_empty());
    }

    #[test]
    fn a_note_moves_to_another_list_of_its_book() {
        let storage = MemoryStorage::default();
        let store = NotesStore::default();
        let general = store.notes(&storage, &shop()).unwrap().open_list;
        let note = store
            .add_note(&storage, &shop(), &general, "a".into())
            .unwrap();
        let release = ListTarget::New {
            name: "Release".into(),
        };
        let moved = store
            .move_note(&storage, &shop(), &note.id, &shop(), release)
            .unwrap();
        let notes = store.notes(&storage, &shop()).unwrap();
        assert_eq!(notes.notes, std::slice::from_ref(&moved.note));
        assert_eq!(notes.lists[1].id, moved.note.list);
        // the list open stays
        assert_eq!(notes.open_list, general);

        store
            .unmove_note(&storage, &shop(), note.clone(), &shop())
            .unwrap();
        assert_eq!(store.notes(&storage, &shop()).unwrap().notes, [note]);
    }

    #[test]
    fn an_undone_move_puts_the_note_back_as_it_was() {
        let storage = MemoryStorage::default();
        let store = NotesStore::default();
        let general = store.notes(&storage, &shop()).unwrap().open_list;
        for text in ["c", "b", "a"] {
            store
                .add_note(&storage, &shop(), &general, text.into())
                .unwrap();
        }
        let b = store.notes(&storage, &shop()).unwrap().notes[1].clone();
        let moved = store
            .move_note(&storage, &shop(), &b.id, &docs(), ListTarget::Open)
            .unwrap();
        store
            .unmove_note(&storage, &docs(), b.clone(), &shop())
            .unwrap();
        assert_eq!(texts(&store, &storage, &shop(), &general), ["a", "b", "c"]);
        assert!(store.notes(&storage, &docs()).unwrap().notes.is_empty());
        assert_eq!(moved.to, "/dev/docs");
    }

    #[test]
    fn a_status_given_back_has_the_start_it_had() {
        let storage = MemoryStorage::default();
        let store = NotesStore::default();
        let general = store.notes(&storage, &shop()).unwrap().open_list;
        let id = store
            .add_note(&storage, &shop(), &general, "a".into())
            .unwrap()
            .id;
        let set = |status, since| {
            store
                .set_note_status(&storage, &shop(), &id, status, since)
                .unwrap()
        };
        let started = set(NoteStatus::InProgress, Some(5));
        let done = set(NoteStatus::Done, None);
        assert_eq!(done, done_at(started.clone(), done.since));
        assert!(done.since > started.since);
        assert_eq!(set(started.status, Some(started.since)), started);
    }

    #[test]
    fn an_undone_move_keeps_what_was_written_since() {
        let storage = MemoryStorage::default();
        let store = NotesStore::default();
        let general = store.notes(&storage, &shop()).unwrap().open_list;
        let id = store
            .add_note(&storage, &shop(), &general, "a".into())
            .unwrap()
            .id;
        // the Inbox takes its status away: it goes back with it
        let was = store
            .set_note_status(&storage, &shop(), &id, NoteStatus::InProgress, Some(5))
            .unwrap();
        let release = ListTarget::New {
            name: "Release".into(),
        };
        for (to, list) in [
            (Book::Inbox, ListTarget::Open),
            (docs(), ListTarget::Open),
            (shop(), release),
        ] {
            store.move_note(&storage, &shop(), &id, &to, list).unwrap();
            let text = format!("a, then in {}", to.key());
            let now = store
                .set_note_text(&storage, &to, &id, text.clone())
                .unwrap();
            let back = store
                .unmove_note(&storage, &to, was.clone(), &shop())
                .unwrap();
            let expected = Note {
                text,
                edited: now.edited,
                ..was.clone()
            };
            assert_eq!(back, expected);
            assert_eq!(store.notes(&storage, &shop()).unwrap().notes, [back]);
        }
    }

    #[test]
    fn a_move_that_cannot_be_written_leaves_the_note_where_it_was() {
        let storage = MemoryStorage::default();
        let store = NotesStore::default();
        let general = store.notes(&storage, &shop()).unwrap().open_list;
        let note = store
            .add_note(&storage, &shop(), &general, "a".into())
            .unwrap();
        storage.fail_writes.store(true, Ordering::Relaxed);
        assert!(store
            .move_note(&storage, &shop(), &note.id, &docs(), ListTarget::Open)
            .is_err());
        storage.fail_writes.store(false, Ordering::Relaxed);
        assert_eq!(store.notes(&storage, &shop()).unwrap().notes, [note]);
        assert!(store.notes(&storage, &docs()).unwrap().notes.is_empty());
    }
}
