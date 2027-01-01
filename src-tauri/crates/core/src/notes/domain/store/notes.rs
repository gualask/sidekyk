//! The store's changes to a book's notes: adding, editing, placing, deleting and moving them,
//! giving them a status, and one project's going to another.

use super::subtasks::new_subtask;
use super::{now, project_only, NotesStore};
use crate::notes::domain::book::{NoteBook, Touched};
use crate::notes::domain::contracts::{
    Book, ImageTarget, MovedNote, NewSubtask, Note, NotePart, NoteStatus, Place,
};
use crate::notes::domain::ports::NotesStorage;
use crate::shared::id::new_id_unused;

/// A new id no note of `book` has, nor any sub-task: either becomes the other.
pub(super) fn new_note_id(book: &NoteBook) -> String {
    new_id_unused(|id| book.has_id(id))
}

/// The status a note written in `book`, or moved there, begins with: to do in a book without
/// statuses. The page decides it the same way (`begunIn`, `src/modules/notes/domain/status.ts`).
pub(super) fn begun_in(book: &Book, status: NoteStatus) -> NoteStatus {
    if book.has_statuses() {
        status
    } else {
        NoteStatus::Todo
    }
}

/// The part `target` names in `notes`, the notes of `book`: a new note's own, on top, written with
/// `text`, or one there, given `text` when some. What it touched comes back too.
pub(super) fn target_part(
    book: &Book,
    notes: &mut NoteBook,
    target: ImageTarget,
    text: Option<String>,
    now: u64,
) -> anyhow::Result<(NotePart, Vec<Touched>)> {
    match target {
        ImageTarget::New { status } => {
            let id = new_note_id(notes);
            let status = begun_in(book, status);
            let part = NotePart::own(&id);
            let text = text.unwrap_or_default();
            let (_, touched) = notes.add(id, text, status, Vec::new(), now)?;
            Ok((part, touched))
        }
        ImageTarget::Part { part } => {
            let touched = match text {
                Some(text) => notes.set_text(&part, text, now)?.1,
                None => Vec::new(),
            };
            Ok((part, touched))
        }
    }
}

impl NotesStore {
    /// Writes a note on top of its book with its sub-tasks, begun with `status`; to do in the
    /// Inbox.
    pub fn add_note(
        &self,
        storage: &dyn NotesStorage,
        book: &Book,
        text: String,
        status: NoteStatus,
        subtasks: Vec<NewSubtask>,
    ) -> anyhow::Result<Note> {
        let status = begun_in(book, status);
        self.change(storage, book, |notes| {
            let new = |subtask| new_subtask(notes, subtask);
            let subtasks = subtasks.into_iter().map(new).collect();
            notes.add(new_note_id(notes), text, status, subtasks, now())
        })
    }

    pub fn set_text(
        &self,
        storage: &dyn NotesStorage,
        book: &Book,
        part: &NotePart,
        text: String,
    ) -> anyhow::Result<Note> {
        self.change(storage, book, |notes| notes.set_text(part, text, now()))
    }

    /// Gives a note a status begun now.
    pub fn set_note_status(
        &self,
        storage: &dyn NotesStorage,
        book: &Book,
        id: &str,
        status: NoteStatus,
    ) -> anyhow::Result<Note> {
        project_only(book, "status")?;
        self.change(storage, book, |notes| notes.set_status(id, status, now()))
    }

    /// Takes off the status a note began at `since`, unless another came since.
    pub fn undo_note_status(
        &self,
        storage: &dyn NotesStorage,
        book: &Book,
        id: &str,
        since: u64,
    ) -> anyhow::Result<Note> {
        project_only(book, "status")?;
        self.change(storage, book, |notes| notes.undo_status(id, since))
    }

    /// Puts a note right after the note `after`, or on top; the notes whose place changed come
    /// back.
    pub fn place_note(
        &self,
        storage: &dyn NotesStorage,
        book: &Book,
        id: &str,
        after: Option<&str>,
    ) -> anyhow::Result<Vec<Note>> {
        project_only(book, "order")?;
        let place = Place::right_after(after);
        self.change_notes(storage, book, |notes| notes.place(id, &place))
    }

    /// Puts a note that was deleted, or made a sub-task, back in the place it had, with the record
    /// it had and what was written since in the sub-task, which goes (undo). The notes changed
    /// come back.
    pub fn restore_note(
        &self,
        storage: &dyn NotesStorage,
        book: &Book,
        was: Note,
    ) -> anyhow::Result<Vec<Note>> {
        self.change_notes(storage, book, |notes| notes.restore(was, now()))
    }

    pub fn delete_note(
        &self,
        storage: &dyn NotesStorage,
        book: &Book,
        id: &str,
    ) -> anyhow::Result<()> {
        self.change(storage, book, |notes| Ok(((), notes.delete(id)?)))
    }

    /// Moves a note to another book, keeping its id: on top of it. It keeps its status, but in the
    /// Inbox, where it is to do.
    pub fn move_note(
        &self,
        storage: &dyn NotesStorage,
        from: &Book,
        id: &str,
        to: &Book,
    ) -> anyhow::Result<MovedNote> {
        let note = self.exchange(storage, from, to, |giving, taking| {
            let mut note = giving.find(id)?.clone();
            note.statuses.give(begun_in(to, note.status()), now());
            let (note, took) = taking.receive(note)?;
            Ok((note, giving.take_out(id), took))
        })?;
        Ok(MovedNote {
            to: to.key().into(),
            note,
        })
    }

    /// Puts a moved note back in the place `original` had in `home`, as it is by then
    /// (`take_back`), out of `at` (undo). In the Inbox it is to do again.
    pub fn unmove_note(
        &self,
        storage: &dyn NotesStorage,
        at: &Book,
        original: Note,
        home: &Book,
    ) -> anyhow::Result<Note> {
        self.exchange(storage, at, home, |giving, taking| {
            // a book without statuses added one to the record: it goes with the move
            let (mut note, gave) = giving.take_back(original, at.has_statuses(), now());
            note.statuses.give(begun_in(home, note.status()), now());
            let took = taking.restore(note.clone(), now())?;
            Ok((note, gave, took))
        })
    }

    /// Moves every note of `from` into `into`, below its own in their order, then deletes `from`:
    /// a project merged into another.
    pub fn merge_book(
        &self,
        storage: &dyn NotesStorage,
        from: &Book,
        into: &Book,
    ) -> anyhow::Result<()> {
        project_only(from, "merge")?;
        project_only(into, "merge")?;
        self.exchange(storage, from, into, |giving, taking| {
            // `from` goes whole below: nothing of it is written again
            Ok(((), Vec::new(), taking.put_below(giving.notes.clone())?))
        })?;
        self.delete_book(storage, from)
    }
}

#[cfg(test)]
mod tests {
    use std::sync::atomic::Ordering;

    use super::super::tests::*;
    use super::*;
    use crate::notes::domain::{board_order, INBOX_BOOK};

    #[test]
    fn a_note_moves_between_books_keeping_its_id() {
        let storage = MemoryStorage::default();
        let store = NotesStore::default();
        let note = written(&store, &storage, &shop(), "a");
        let done = store
            .set_note_status(&storage, &shop(), &note.id, NoteStatus::Done)
            .unwrap();
        written(&store, &storage, &Book::Inbox, "b");

        // into the Inbox a note is to do, its record going on, on top
        let moved = store
            .move_note(&storage, &shop(), &note.id, &Book::Inbox)
            .unwrap();
        assert_eq!(moved.to, INBOX_BOOK);
        assert_eq!(moved.note.id, note.id);
        let mut record = done.statuses.clone();
        record.give(NoteStatus::Todo, moved.note.since());
        assert_eq!(moved.note.statuses, record);
        assert_eq!(texts(&store, &storage, &Book::Inbox), ["a", "b"]);
        assert!(store.notes(&storage, &shop()).unwrap().is_empty());

        store
            .move_note(&storage, &Book::Inbox, &note.id, &docs())
            .unwrap();
        assert_eq!(texts(&store, &storage, &docs()), ["a"]);
        assert_eq!(texts(&store, &storage, &Book::Inbox), ["b"]);

        // between projects it keeps its record as it is
        let there = store
            .set_note_status(&storage, &docs(), &note.id, NoteStatus::ToConfirm)
            .unwrap();
        let moved = store
            .move_note(&storage, &docs(), &note.id, &shop())
            .unwrap();
        let expected = Note {
            position: moved.note.position,
            ..there
        };
        assert_eq!(moved.note, expected);

        // as read from the files
        let fresh = NotesStore::default();
        assert_eq!(fresh.notes(&storage, &shop()).unwrap(), [moved.note]);
        assert!(fresh.notes(&storage, &docs()).unwrap().is_empty());
    }

    #[test]
    fn an_undone_move_puts_the_note_back_as_it_was() {
        let storage = MemoryStorage::default();
        let store = NotesStore::default();
        for text in ["c", "b", "a"] {
            written(&store, &storage, &shop(), text);
        }
        let b = store.notes(&storage, &shop()).unwrap()[1].clone();
        let moved = store.move_note(&storage, &shop(), &b.id, &docs()).unwrap();
        store
            .unmove_note(&storage, &docs(), b.clone(), &shop())
            .unwrap();
        assert_eq!(texts(&store, &storage, &shop()), ["a", "b", "c"]);
        assert!(store.notes(&storage, &docs()).unwrap().is_empty());
        assert_eq!(moved.to, "/dev/docs");
    }

    #[test]
    fn a_status_undone_gives_back_the_note_as_it_was() {
        let storage = MemoryStorage::default();
        let store = NotesStore::default();
        let id = written(&store, &storage, &shop(), "a").id;
        let started = store
            .set_note_status(&storage, &shop(), &id, NoteStatus::InProgress)
            .unwrap();
        let done = store
            .set_note_status(&storage, &shop(), &id, NoteStatus::Done)
            .unwrap();
        let undone = store
            .undo_note_status(&storage, &shop(), &id, done.since())
            .unwrap();
        assert_eq!(undone, started);
        assert_eq!(
            NotesStore::default().notes(&storage, &shop()).unwrap(),
            [started]
        );
    }

    #[test]
    fn an_undone_move_keeps_what_was_written_since() {
        let storage = MemoryStorage::default();
        let store = NotesStore::default();
        let id = written(&store, &storage, &shop(), "a").id;
        // the Inbox makes it to do: it goes back with the record it had
        let was = store
            .set_note_status(&storage, &shop(), &id, NoteStatus::InProgress)
            .unwrap();
        for to in [Book::Inbox, docs()] {
            store.move_note(&storage, &shop(), &id, &to).unwrap();
            let text = format!("a, then in {}", to.key());
            let now = store
                .set_text(&storage, &to, &NotePart::own(&id), text.clone())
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
            assert_eq!(store.notes(&storage, &shop()).unwrap(), [back]);
        }
    }

    #[test]
    fn a_note_an_undo_brings_back_to_the_inbox_is_to_do() {
        let storage = MemoryStorage::default();
        let store = NotesStore::default();
        let was = written(&store, &storage, &Book::Inbox, "milk");
        store
            .move_note(&storage, &Book::Inbox, &was.id, &shop())
            .unwrap();
        store
            .set_note_status(&storage, &shop(), &was.id, NoteStatus::Done)
            .unwrap();
        let back = store
            .unmove_note(&storage, &shop(), was.clone(), &Book::Inbox)
            .unwrap();
        assert_eq!(back.status(), NoteStatus::Todo);
        assert_eq!(store.notes(&storage, &Book::Inbox).unwrap(), [back]);
    }

    #[test]
    fn a_move_that_cannot_be_written_leaves_the_note_where_it_was() {
        let storage = MemoryStorage::default();
        let store = NotesStore::default();
        let note = written(&store, &storage, &shop(), "a");
        storage.fail_writes.store(true, Ordering::Relaxed);
        assert!(store
            .move_note(&storage, &shop(), &note.id, &docs())
            .is_err());
        storage.fail_writes.store(false, Ordering::Relaxed);
        assert_eq!(store.notes(&storage, &shop()).unwrap(), [note]);
        assert!(store.notes(&storage, &docs()).unwrap().is_empty());
    }

    #[test]
    fn a_project_merged_brings_its_notes_below_with_their_records_and_goes() {
        let storage = MemoryStorage::default();
        let store = NotesStore::default();
        for text in ["second", "first"] {
            written(&store, &storage, &shop(), text);
        }
        let first = store.notes(&storage, &shop()).unwrap()[1].clone();
        let started = store
            .set_note_status(&storage, &shop(), &first.id, NoteStatus::InProgress)
            .unwrap();
        for text in ["theirs, below", "theirs"] {
            written(&store, &storage, &docs(), text);
        }

        store.merge_book(&storage, &shop(), &docs()).unwrap();
        let expected = ["theirs", "theirs, below", "first", "second"];
        assert_eq!(texts(&store, &storage, &docs()), expected);
        let mut merged = NotesStore::default().notes(&storage, &docs()).unwrap();
        merged.sort_by(board_order);
        assert_eq!(merged[2].statuses, started.statuses);
        assert_eq!(store.count(&storage, &shop()).unwrap().open, 0);
        assert_eq!(storage.folders().unwrap().len(), 1);
    }
}
