//! A book's notes in memory, and every change to them. Pure: each change says which files it
//! touched, and `NotesStore` writes them. The changes to notes are in `notes`, those to their text
//! and images in `content`, those to their sub-tasks in `subtasks`.

mod content;
mod notes;
mod subtasks;

use std::collections::HashSet;

pub(super) use subtasks::CannotNest;
pub use subtasks::MAX_SUBTASKS;

use super::contracts::{Book, Note, NoteImage, NoteStatus, NotesCount, Subtask};
use super::status::by_place;
use crate::shared::error::{user_facing, UserFacingErrorCode};
use crate::shared::id::is_id;

/// The longest text of a note or of a sub-task, in bytes of UTF-8: a long answer of an agent fits
/// many times over.
pub const MAX_NOTE_BYTES: usize = 1024 * 1024;

/// The longest text as JSON: a control character, one byte, is escaped as six.
pub const MAX_NOTE_JSON_BYTES: usize = MAX_NOTE_BYTES * 6;

/// A note a change touched, by its id: its file is written as it now is, or removed when it is
/// gone.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub(super) enum Touched {
    Note(String),
    /// A position changes the order of a page but leaves the card revision valid.
    Position(String),
}

impl Touched {
    pub(super) fn id(&self) -> &str {
        match self {
            Self::Note(id) | Self::Position(id) => id,
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub(super) struct NoteBook {
    /// In no particular order.
    pub(super) notes: Vec<Note>,
    /// Whether they have a status (`Book::has_statuses`); else each is to do.
    has_statuses: bool,
}

pub(super) fn missing() -> anyhow::Error {
    user_facing(UserFacingErrorCode::NoteMissing)
}

pub(super) fn checked_text(text: &str) -> anyhow::Result<()> {
    if text.len() > MAX_NOTE_BYTES {
        return Err(user_facing(UserFacingErrorCode::NoteTooLong));
    }
    Ok(())
}

/// An id names a file, so nothing but one the app made is let through.
pub(super) fn checked_id(id: &str) -> anyhow::Result<()> {
    anyhow::ensure!(is_id(id), "not a note id: {id:?}");
    Ok(())
}

/// A note handed back by the frontend or another book, before it is stored: a sub-task's id may
/// name a file too, once it is a note, and so do the ids of the images.
pub(super) fn checked_note(note: &Note) -> anyhow::Result<()> {
    checked_id(&note.id)?;
    checked_text(&note.text)?;
    anyhow::ensure!(note.position.is_finite(), "a position must be a number");
    note.images.iter().try_for_each(checked_image)?;
    note.subtasks.iter().try_for_each(checked_subtask)?;
    let subtasks = note.subtasks.iter().map(|s| s.id.as_str());
    let images = note.every_image().flat_map(|image| image.ids());
    let mut seen = HashSet::from([note.id.as_str()]);
    for id in subtasks.chain(images) {
        anyhow::ensure!(seen.insert(id), "an id twice in a note: {id}");
    }
    Ok(())
}

/// A sub-task handed back, as `checked_note`.
fn checked_subtask(subtask: &Subtask) -> anyhow::Result<()> {
    checked_id(&subtask.id)?;
    checked_text(&subtask.text)?;
    subtask.images.iter().try_for_each(checked_image)
}

/// An image handed back: every id it has names its files.
fn checked_image(image: &NoteImage) -> anyhow::Result<()> {
    image.ids().try_for_each(checked_id)
}

/// The position on top of a book whose first note is at `first`, if it has one.
fn above(first: Option<f64>) -> f64 {
    first.map_or(0.0, |position| position - 1.0)
}

/// The position at the bottom of a book whose last note is at `last`, if it has one.
fn below(last: Option<f64>) -> f64 {
    last.map_or(0.0, |position| position + 1.0)
}

impl NoteBook {
    /// The notes of `book` as read whole, made consistent: an id is in it once. A note stays over a
    /// sub-task of the same id, of two sub-tasks the first in the user's order does: a change that
    /// wrote the note receiving one and not the note giving it left it in both. What it had to
    /// mend is touched, so the next write stores it.
    pub(super) fn mended(book: &Book, notes: Vec<Note>) -> (Self, Vec<Touched>) {
        let mut read = Self {
            notes,
            has_statuses: book.has_statuses(),
        };
        let mut touched = Vec::new();
        if read.notes.iter().all(|n| n.subtasks.is_empty()) {
            return (read, touched);
        }
        read.notes.sort_by(by_place);
        let mut seen: HashSet<String> = read.notes.iter().map(|n| n.id.clone()).collect();
        for note in &mut read.notes {
            let before = note.subtasks.len();
            note.subtasks.retain(|s| seen.insert(s.id.clone()));
            if note.subtasks.len() < before {
                touched.push(Touched::Note(note.id.clone()));
            }
        }
        (read, touched)
    }

    /// The status a note begins with here, written or moved in with `status`: to do where notes
    /// have none. The page decides it the same way (`begunIn`,
    /// `src/modules/notes/domain/status.ts`).
    fn begun(&self, status: NoteStatus) -> NoteStatus {
        if self.has_statuses {
            status
        } else {
            NoteStatus::Todo
        }
    }

    /// `note` as it comes in from another book, its record going on.
    fn entering(&self, mut note: Note, now: u64) -> Note {
        note.statuses.give(self.begun(note.status()), now);
        note
    }

    /// How many of its notes are open, how many done.
    pub(super) fn count(&self) -> NotesCount {
        let open = self.notes.iter().filter(|n| n.is_open()).count() as u32;
        NotesCount {
            open,
            done: self.notes.len() as u32 - open,
        }
    }

    pub(super) fn note(&self, id: &str) -> Option<&Note> {
        self.notes.iter().find(|n| n.id == id)
    }

    /// Whether `id` names a note here, or a sub-task of one.
    pub(super) fn has_id(&self, id: &str) -> bool {
        self.notes
            .iter()
            .any(|n| n.id == id || n.subtask(id).is_some())
    }

    /// The notes `touched` names, each once, as they are now; one gone is left out.
    pub(super) fn named_by(&self, touched: &[Touched]) -> Vec<Note> {
        let mut seen = HashSet::new();
        touched
            .iter()
            .filter(|t| seen.insert(t.id()))
            .filter_map(|t| self.note(t.id()).cloned())
            .collect()
    }

    /// The note of `id`, or `note_missing`.
    pub(super) fn find(&self, id: &str) -> anyhow::Result<&Note> {
        self.note(id).ok_or_else(missing)
    }

    /// Puts a note in, in place of the one with its id if any.
    pub(super) fn replace(&mut self, note: Note) -> Touched {
        let previous = self
            .notes
            .iter()
            .position(|n| n.id == note.id)
            .map(|index| self.notes.remove(index));
        let position_only = previous.is_some_and(|before| {
            let elsewhere = Note {
                position: note.position,
                ..before
            };
            elsewhere == note
        });
        let touched = if position_only {
            Touched::Position(note.id.clone())
        } else {
            Touched::Note(note.id.clone())
        };
        self.notes.push(note);
        touched
    }

    pub(super) fn note_mut(&mut self, id: &str) -> anyhow::Result<&mut Note> {
        self.notes
            .iter_mut()
            .find(|n| n.id == id)
            .ok_or_else(missing)
    }

    /// The notes but `except`, from the top, done or not: each keeps its place for when it is open
    /// again.
    pub(super) fn in_place(&self, except: Option<&str>) -> Vec<&Note> {
        let mut notes: Vec<&Note> = self
            .notes
            .iter()
            .filter(|n| Some(n.id.as_str()) != except)
            .collect();
        notes.sort_by(|a, b| by_place(a, b));
        notes
    }

    /// The position on top of the notes but `except`.
    pub(super) fn top_position(&self, except: Option<&str>) -> f64 {
        above(self.in_place(except).first().map(|n| n.position))
    }
}

#[cfg(test)]
pub(super) mod tests {
    use super::*;
    use crate::notes::domain::status::Statuses;
    use crate::notes::domain::{
        test_note, test_subtask, ImageKind, MarkedImage, Place, SourceImage, SubtaskStatus,
    };

    pub(crate) fn id(n: u32) -> String {
        format!("{n:016x}")
    }

    /// The texts of a book's open notes, from the top.
    pub(crate) fn order(book: &NoteBook) -> Vec<String> {
        book.in_place(None)
            .into_iter()
            .filter(|n| n.is_open())
            .map(|n| n.text.clone())
            .collect()
    }

    /// A project's book as read from its files.
    fn read(notes: Vec<Note>) -> (NoteBook, Vec<Touched>) {
        let project = Book::Project {
            id: id(0),
            name: "shop".into(),
        };
        NoteBook::mended(&project, notes)
    }

    /// A project's book without notes.
    pub(crate) fn empty() -> NoteBook {
        read(Vec::new()).0
    }

    pub(crate) fn with_notes(texts: &[&str]) -> NoteBook {
        let mut book = empty();
        // added bottom first, so they read top to bottom as given
        for (n, text) in texts.iter().rev().enumerate() {
            let id = id(n as u32 + 1);
            book.add(id, (*text).into(), NoteStatus::Todo, Vec::new(), 1)
                .unwrap();
        }
        book
    }

    pub(crate) fn id_of(book: &NoteBook, text: &str) -> String {
        book.notes
            .iter()
            .find(|n| n.text == text)
            .unwrap()
            .id
            .clone()
    }

    pub(crate) fn subtask(n: u32, text: &str) -> Subtask {
        test_subtask(&id(n), text)
    }

    #[test]
    fn a_count_tells_open_and_done_notes_apart() {
        assert_eq!(empty().count(), NotesCount::default());
        let mut book = with_notes(&["a", "b", "c"]);
        book.set_status(&id_of(&book, "a"), NoteStatus::Done, 10)
            .unwrap();
        book.set_status(&id_of(&book, "b"), NoteStatus::ToConfirm, 10)
            .unwrap();
        assert_eq!(book.count(), NotesCount { open: 2, done: 1 });
    }

    #[test]
    fn where_notes_have_no_status_one_is_to_do_however_it_comes_in() {
        let (mut inbox, _) = NoteBook::mended(&Book::Inbox, Vec::new());
        let begun = |book: &NoteBook, n: u32| book.find(&id(n)).unwrap().statuses.clone();
        let parts = vec![Subtask {
            status: SubtaskStatus::InProgress,
            ..subtask(2, "part")
        }];
        inbox
            .add(id(1), "written".into(), NoteStatus::ToConfirm, parts, 3)
            .unwrap();
        inbox
            .take_subtask_out(&id(1), &id(2), &Place::Top, 4)
            .unwrap();
        assert_eq!(begun(&inbox, 1), Statuses::begun(NoteStatus::Todo, 3));
        assert_eq!(begun(&inbox, 2), Statuses::begun(NoteStatus::Todo, 4));

        // from a project, moved or moved back, its record goes on
        let done = |n: u32| Note {
            statuses: Statuses::begun(NoteStatus::Done, 1),
            ..test_note(&id(n), "done")
        };
        inbox.receive(done(5), 7).unwrap();
        inbox.restore(done(6), 8).unwrap();
        for (n, since) in [(5, 7), (6, 8)] {
            let mut record = done(n).statuses;
            record.give(NoteStatus::Todo, since);
            assert_eq!(begun(&inbox, n), record);
        }
    }

    #[test]
    fn a_note_put_in_where_only_its_place_differs_touches_that_alone() {
        let mut book = with_notes(&["a"]);
        let a = book.notes[0].clone();
        let moved = Note {
            position: 4.0,
            ..a.clone()
        };
        assert_eq!(book.replace(moved.clone()), Touched::Position(a.id.clone()));
        let changed = [
            Note {
                statuses: Statuses::begun(NoteStatus::InProgress, 1),
                ..moved.clone()
            },
            Note {
                statuses: Statuses::begun(NoteStatus::Todo, 7),
                ..moved.clone()
            },
            Note {
                subtasks: vec![subtask(8, "part")],
                ..moved.clone()
            },
        ];
        for note in changed {
            book.replace(moved.clone());
            assert_eq!(book.replace(note), Touched::Note(a.id.clone()));
        }
    }

    #[test]
    fn an_id_read_twice_stays_where_it_was_first_a_note_over_a_sub_task() {
        let card = |n: u32, position: f64, subtasks: Vec<Subtask>| Note {
            position,
            subtasks,
            ..test_note(&id(n), "")
        };
        let parts = |book: &NoteBook, n: u32| -> Vec<String> {
            let note = book.find(&id(n)).unwrap();
            note.subtasks.iter().map(|s| s.text.clone()).collect()
        };
        let (book, touched) = read(vec![
            card(1, 2.0, vec![subtask(4, "given"), subtask(5, "kept")]),
            card(2, 1.0, vec![subtask(3, "a card too"), subtask(4, "taken")]),
            card(3, 3.0, Vec::new()),
        ]);
        assert_eq!(parts(&book, 1), ["kept"]);
        assert_eq!(parts(&book, 2), ["taken"]);
        assert!(book.note(&id(3)).is_some());
        assert_eq!(touched, [Touched::Note(id(2)), Touched::Note(id(1))]);

        let once = vec![card(1, 0.0, vec![subtask(2, "part")]), card(3, 1.0, vec![])];
        let (book, touched) = read(once.clone());
        assert_eq!((book.notes, touched), (once, Vec::new()));
    }

    #[test]
    fn no_id_that_names_a_file_gets_in_unless_the_app_made_it() {
        let marked = |own: &str, source: &str| {
            let source = SourceImage {
                id: source.into(),
                kind: ImageKind::Png,
                bytes: 1,
            };
            let image = NoteImage {
                id: own.into(),
                kind: ImageKind::Png,
                width: 1,
                height: 1,
                bytes: 1,
                marked: Some(MarkedImage {
                    source,
                    marks: Vec::new(),
                }),
            };
            checked_note(&Note {
                images: vec![image],
                ..test_note(&id(1), "")
            })
        };
        assert!(marked(&id(2), &id(3)).is_ok());
        assert!(marked("../2", &id(3)).is_err());
        assert!(marked(&id(2), "../3").is_err());
        assert!(marked(&id(2), &id(2)).is_err());
    }
}
