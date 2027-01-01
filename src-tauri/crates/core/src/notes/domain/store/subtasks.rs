//! The store's changes to the sub-tasks of a book's notes, a note made one and one made a note.
//! Each answers with the notes it changed, as they are then; one that went is not among them. The
//! Inbox takes them all: what it has none of is its notes' (`Book::has_statuses`).

use super::notes::{begun_in, new_note_id};
use super::{now, NotesStore};
use crate::notes::domain::book::NoteBook;
use crate::notes::domain::contracts::{
    Book, NewSubtask, Note, NoteStatus, Place, Subtask, SubtaskStatus,
};
use crate::notes::domain::ports::NotesStorage;

/// `new` as a sub-task to add in `book`, with an id of its own there.
pub(super) fn new_subtask(book: &NoteBook, new: NewSubtask) -> Subtask {
    Subtask {
        id: new_note_id(book),
        text: new.text,
        status: new.status,
        images: Vec::new(),
    }
}

impl NotesStore {
    /// Adds a sub-task to do below those of `note`.
    pub fn add_subtask(
        &self,
        storage: &dyn NotesStorage,
        book: &Book,
        note: &str,
        text: String,
    ) -> anyhow::Result<Vec<Note>> {
        self.change_notes(storage, book, |notes| {
            let status = SubtaskStatus::Todo;
            let subtask = new_subtask(notes, NewSubtask { text, status });
            notes.add_subtask(note, subtask, now())
        })
    }

    pub fn set_subtask_status(
        &self,
        storage: &dyn NotesStorage,
        book: &Book,
        note: &str,
        id: &str,
        status: SubtaskStatus,
    ) -> anyhow::Result<Vec<Note>> {
        self.change_notes(storage, book, |notes| {
            notes.set_subtask_status(note, id, status, now())
        })
    }

    /// Puts a sub-task of `note` in `into`, that note or another, right after its sub-task `after`,
    /// or on top.
    pub fn place_subtask(
        &self,
        storage: &dyn NotesStorage,
        book: &Book,
        note: &str,
        id: &str,
        into: &str,
        after: Option<&str>,
    ) -> anyhow::Result<Vec<Note>> {
        self.change_notes(storage, book, |notes| {
            notes.place_subtask(note, id, into, after, now())
        })
    }

    /// Makes the note `id` the last sub-task of `into`; `restore_note` with the note as it was
    /// undoes it.
    pub fn nest_note(
        &self,
        storage: &dyn NotesStorage,
        book: &Book,
        id: &str,
        into: &str,
    ) -> anyhow::Result<Vec<Note>> {
        self.change_notes(storage, book, |notes| notes.nest(id, into, now()))
    }

    /// Makes a sub-task of `note` a note begun with `status`, right after the note `after` or on
    /// top; to do in the Inbox. `restore_subtask` undoes it.
    pub fn take_subtask_out(
        &self,
        storage: &dyn NotesStorage,
        book: &Book,
        note: &str,
        id: &str,
        status: NoteStatus,
        after: Option<&str>,
    ) -> anyhow::Result<Vec<Note>> {
        let status = begun_in(book, status);
        let place = Place::right_after(after);
        self.change_notes(storage, book, |notes| {
            notes.take_subtask_out(note, id, status, &place, now())
        })
    }

    /// Deletes a sub-task; `restore_subtask` undoes it.
    pub fn delete_subtask(
        &self,
        storage: &dyn NotesStorage,
        book: &Book,
        note: &str,
        id: &str,
    ) -> anyhow::Result<Vec<Note>> {
        self.change_notes(storage, book, |notes| notes.delete_subtask(note, id, now()))
    }

    /// Puts a sub-task of `note` that was deleted, or made a note, back at `index` as it was, with
    /// what was written in the note it became, which goes (undo).
    pub fn restore_subtask(
        &self,
        storage: &dyn NotesStorage,
        book: &Book,
        note: &str,
        was: Subtask,
        index: usize,
    ) -> anyhow::Result<Vec<Note>> {
        self.change_notes(storage, book, |notes| {
            notes.restore_subtask(note, was, index, now())
        })
    }
}

#[cfg(test)]
mod tests {
    use super::super::images::tests::{files_of, screenshot};
    use super::super::tests::*;
    use super::*;
    use crate::notes::domain::book::MAX_NOTE_BYTES;
    use crate::notes::domain::contracts::{ImageTarget, NotePart};
    use crate::notes::domain::files::note_file;
    use crate::notes::domain::images::image_file;
    use crate::shared::error::{user_facing_code, UserFacingErrorCode};

    /// A note of `shop()` with one sub-task, and the two of them.
    fn split(store: &NotesStore, storage: &MemoryStorage) -> (Note, Subtask) {
        let note = written(store, storage, &shop(), "card");
        let mut notes = store
            .add_subtask(storage, &shop(), &note.id, "part".into())
            .unwrap();
        let note = notes.remove(0);
        let part = note.subtasks[0].clone();
        (note, part)
    }

    /// The notes of `shop()` as the next session reads them.
    fn read_again(storage: &MemoryStorage) -> Vec<Note> {
        NotesStore::default().notes(storage, &shop()).unwrap()
    }

    #[test]
    fn a_note_is_written_with_its_sub_tasks_in_one_write() {
        let storage = MemoryStorage::default();
        let store = NotesStore::default();
        let new = |text: &str, status| NewSubtask {
            text: text.into(),
            status,
        };
        let given = vec![
            new("one", SubtaskStatus::Done),
            new("two", SubtaskStatus::Todo),
        ];
        let note = store
            .add_note(&storage, &shop(), "".into(), NoteStatus::Todo, given)
            .unwrap();
        let said: Vec<_> = note
            .subtasks
            .iter()
            .map(|s| (s.text.as_str(), s.status))
            .collect();
        assert_eq!(
            said,
            [("one", SubtaskStatus::Done), ("two", SubtaskStatus::Todo)]
        );
        assert_eq!(read_again(&storage), [note]);
        // `project.json`, then the note
        assert_eq!(storage.writes.load(std::sync::atomic::Ordering::Relaxed), 2);
    }

    #[test]
    fn a_note_made_a_sub_task_leaves_no_file_and_out_again_has_its_own() {
        let storage = MemoryStorage::default();
        let store = NotesStore::default();
        let (card, _) = split(&store, &storage);
        let single = written(&store, &storage, &shop(), "single");
        let changed = store
            .nest_note(&storage, &shop(), &single.id, &card.id)
            .unwrap();
        assert_eq!(read_again(&storage), changed);
        assert_eq!(changed[0].subtasks[1].id, single.id);

        let changed = store
            .take_subtask_out(
                &storage,
                &shop(),
                &card.id,
                &single.id,
                NoteStatus::Done,
                Some(&card.id),
            )
            .unwrap();
        let ids: Vec<&str> = changed.iter().map(|n| n.id.as_str()).collect();
        assert_eq!(ids, [&single.id, &card.id]);
        assert_eq!(changed[0].status(), NoteStatus::Done);
        assert_eq!(read_again(&storage).len(), 2);

        let undone = store
            .restore_note(&storage, &shop(), single.clone())
            .unwrap();
        // the time aside, that of the note made again
        let edited = undone[0].edited;
        assert_eq!(undone, [Note { edited, ..single }]);
    }

    #[test]
    fn in_the_inbox_sub_tasks_have_statuses_and_a_note_made_of_one_is_to_do() {
        let storage = MemoryStorage::default();
        let store = NotesStore::default();
        let list = written(&store, &storage, &Book::Inbox, "groceries");
        for text in ["milk", "bread"] {
            store
                .add_subtask(&storage, &Book::Inbox, &list.id, text.into())
                .unwrap();
        }
        let list = store.notes(&storage, &Book::Inbox).unwrap().remove(0);
        let [milk, bread] = [&list.subtasks[0].id, &list.subtasks[1].id];
        store
            .set_subtask_status(&storage, &Book::Inbox, &list.id, milk, SubtaskStatus::Done)
            .unwrap();
        let changed = store
            .place_subtask(
                &storage,
                &Book::Inbox,
                &list.id,
                milk,
                &list.id,
                Some(bread),
            )
            .unwrap();
        assert_eq!(changed[0].subtasks[1].status, SubtaskStatus::Done);

        // to a project and back it keeps them
        let there = store
            .move_note(&storage, &Book::Inbox, &list.id, &shop())
            .unwrap();
        assert_eq!(there.note.subtasks, changed[0].subtasks);
        store
            .move_note(&storage, &shop(), &list.id, &Book::Inbox)
            .unwrap();

        let out = store
            .take_subtask_out(
                &storage,
                &Book::Inbox,
                &list.id,
                milk,
                NoteStatus::Done,
                Some(&list.id),
            )
            .unwrap();
        assert_eq!(out[0].status(), NoteStatus::Todo);
        assert_eq!(texts(&store, &storage, &Book::Inbox), ["groceries", "milk"]);
    }

    #[test]
    fn a_disk_that_fails_between_two_notes_loses_nothing_and_leaves_one_copy() {
        for nested in [true, false] {
            let storage = MemoryStorage::default();
            let store = NotesStore::default();
            let (card, part) = split(&store, &storage);
            let other = written(&store, &storage, &shop(), "other");
            storage.fail_after(1);
            let failed = if nested {
                store.nest_note(&storage, &shop(), &other.id, &card.id)
            } else {
                store.place_subtask(&storage, &shop(), &card.id, &part.id, &other.id, None)
            };
            assert!(failed.is_err());
            storage.works_again();
            let read = store.notes(&storage, &shop()).unwrap();
            let mut said: Vec<&str> = read.iter().map(|n| n.text.as_str()).collect();
            said.extend(
                read.iter()
                    .flat_map(|n| &n.subtasks)
                    .map(|s| s.text.as_str()),
            );
            said.sort_unstable();
            assert_eq!(said, ["card", "other", "part"], "nested: {nested}");
            // the next change writes what reading mended
            store
                .set_text(&storage, &shop(), &NotePart::own(&card.id), "again".into())
                .unwrap();
            assert_eq!(
                read_again(&storage),
                store.notes(&storage, &shop()).unwrap()
            );
        }
    }

    #[test]
    fn a_note_whose_file_no_read_would_take_is_refused_before_anything_is_written() {
        let storage = MemoryStorage::default();
        let store = NotesStore::default();
        let (card, _) = split(&store, &storage);
        // each control character is six bytes in the file
        let widest = "\u{1}".repeat(MAX_NOTE_BYTES);
        let single = written(&store, &storage, &shop(), &widest);
        store
            .set_text(&storage, &shop(), &NotePart::own(&card.id), widest.clone())
            .unwrap();
        let before = storage.contents();
        let refused = [
            store.add_subtask(&storage, &shop(), &card.id, widest),
            store.nest_note(&storage, &shop(), &single.id, &card.id),
        ];
        for result in refused {
            assert_eq!(
                user_facing_code(&result.unwrap_err()),
                Some(UserFacingErrorCode::NoteTooLong)
            );
        }
        assert_eq!(storage.contents(), before);
        // the book opens again, here and in the next session
        assert_eq!(store.notes(&storage, &shop()).unwrap().len(), 2);
        assert_eq!(read_again(&storage).len(), 2);
    }

    #[test]
    fn a_sub_task_s_images_are_its_note_s_wherever_it_goes() {
        let storage = MemoryStorage::default();
        let store = NotesStore::default();
        let (card, part) = split(&store, &storage);
        let target = ImageTarget::Part {
            part: NotePart {
                note: card.id.clone(),
                subtask: Some(part.id.clone()),
            },
        };
        let note = store
            .add_images(&storage, &shop(), target, vec![screenshot()])
            .unwrap();
        let image = note.subtasks[0].images[0].clone();
        let served = |store: &NotesStore, book: &Book| {
            let file = image_file(&image);
            store.image(&storage, book, &file).unwrap().is_some()
        };
        assert!(served(&store, &shop()));

        // the first read of a session keeps them
        let next = NotesStore::default();
        next.notes(&storage, &shop()).unwrap();
        assert_eq!(files_of(&storage, &image).len(), 2);
        // out of its note, then moved with it to another book
        next.take_subtask_out(
            &storage,
            &shop(),
            &card.id,
            &part.id,
            NoteStatus::Todo,
            None,
        )
        .unwrap();
        assert!(served(&next, &shop()));
        next.nest_note(&storage, &shop(), &part.id, &card.id)
            .unwrap();
        next.move_note(&storage, &shop(), &card.id, &docs())
            .unwrap();
        assert!(served(&next, &docs()));
        // both folders hold them until each is next read
        let last = NotesStore::default();
        last.notes(&storage, &shop()).unwrap();
        last.notes(&storage, &docs()).unwrap();
        assert_eq!(files_of(&storage, &image).len(), 2);
        assert!(served(&last, &docs()));
        assert!(!storage
            .names()
            .iter()
            .any(|(_, file)| *file == note_file(&part.id)));
    }
}
