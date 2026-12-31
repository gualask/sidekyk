//! A book's notes in memory, and every change to them. Pure: each change says which files it
//! touched, and `NotesStore` writes them. The changes to notes are in `notes`, to lists in
//! `lists`.

mod lists;
mod notes;

use super::contracts::{Note, NoteImage, NoteList, NotesCount, ProjectNotes};
use super::status::by_place;
use crate::shared::error::{user_facing, UserFacingErrorCode};
use crate::shared::id::is_id;

/// The longest note, in bytes of UTF-8: a long answer of an agent fits many times over.
pub const MAX_NOTE_BYTES: usize = 1024 * 1024;

/// A file a change touched.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub(super) enum Touched {
    /// A note to write as it now is, or to remove when it is gone.
    Note(String),
    /// A position changes the order of a page but leaves the card revision valid.
    Position(String),
    Lists,
    State,
}

impl Touched {
    /// What tells its file from the others: a note's place is in the note's own.
    pub(super) fn file(&self) -> Self {
        match self {
            Self::Position(id) => Self::Note(id.clone()),
            other => other.clone(),
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub(super) struct NoteBook {
    /// In the user's order, never empty.
    pub(super) lists: Vec<NoteList>,
    /// In no particular order.
    pub(super) notes: Vec<Note>,
    pub(super) open_list: String,
}

pub(super) fn missing() -> anyhow::Error {
    user_facing(UserFacingErrorCode::NoteMissing)
}

fn list_missing() -> anyhow::Error {
    user_facing(UserFacingErrorCode::NoteListMissing)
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

/// A note handed back by the frontend or another book, before it is stored: its images' ids
/// name files too.
pub(super) fn checked_note(note: &Note) -> anyhow::Result<()> {
    checked_id(&note.id)?;
    checked_text(&note.text)?;
    anyhow::ensure!(note.position.is_finite(), "a position must be a number");
    let mut seen = std::collections::HashSet::new();
    for id in note.images.iter().flat_map(NoteImage::ids) {
        checked_id(id)?;
        anyhow::ensure!(seen.insert(id), "an image twice in a note");
    }
    Ok(())
}

/// The position on top of a list whose first note is at `first`, if it has one.
fn above(first: Option<f64>) -> f64 {
    first.map_or(0.0, |position| position - 1.0)
}

/// The position at the bottom of a list whose last note is at `last`, if it has one.
fn below(last: Option<f64>) -> f64 {
    last.map_or(0.0, |position| position + 1.0)
}

impl NoteBook {
    /// A book's notes as read whole, made consistent: at least one list (a new one,
    /// `first_list`, when none is stored), every note in a list that exists (else in the first),
    /// an open list that exists. What it had to mend is touched, so the next write stores it.
    pub(super) fn mended(
        mut lists: Vec<NoteList>,
        mut notes: Vec<Note>,
        open_list: Option<String>,
        first_list: impl FnOnce() -> NoteList,
    ) -> (Self, Vec<Touched>) {
        let mut touched = Vec::new();
        if lists.is_empty() {
            lists.push(first_list());
            touched.push(Touched::Lists);
        }
        for note in &mut notes {
            if !lists.iter().any(|l| l.id == note.list) {
                note.list = lists[0].id.clone();
                touched.push(Touched::Note(note.id.clone()));
            }
        }
        let open_list = open_list
            .filter(|id| lists.iter().any(|l| &l.id == id))
            .unwrap_or_else(|| lists[0].id.clone());
        let book = Self {
            lists,
            notes,
            open_list,
        };
        (book, touched)
    }

    /// How many of its notes are open, how many done.
    pub(super) fn count(&self) -> NotesCount {
        let open = self.notes.iter().filter(|n| n.is_open()).count() as u32;
        NotesCount {
            open,
            done: self.notes.len() as u32 - open,
        }
    }

    pub(super) fn snapshot(&self) -> ProjectNotes {
        ProjectNotes {
            lists: self.lists.clone(),
            notes: self.notes.clone(),
            open_list: self.open_list.clone(),
        }
    }

    pub(super) fn note(&self, id: &str) -> Option<&Note> {
        self.notes.iter().find(|n| n.id == id)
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

    pub(super) fn list_index(&self, id: &str) -> anyhow::Result<usize> {
        self.lists
            .iter()
            .position(|l| l.id == id)
            .ok_or_else(list_missing)
    }

    /// The notes of a list but `except`, from the top, done or not: each keeps its place for
    /// when it is open again.
    pub(super) fn in_place(&self, list: &str, except: &str) -> Vec<&Note> {
        let mut notes: Vec<&Note> = self
            .notes
            .iter()
            .filter(|n| n.list == list && n.id != except)
            .collect();
        notes.sort_by(|a, b| by_place(a, b));
        notes
    }

    /// The position on top of a list, `except` left out.
    pub(super) fn top_position(&self, list: &str, except: &str) -> f64 {
        above(self.in_place(list, except).first().map(|n| n.position))
    }
}

#[cfg(test)]
pub(super) mod tests {
    use super::*;
    use crate::notes::domain::{test_note, ImageKind, MarkedImage, NoteStatus, SourceImage};

    pub(crate) const GENERAL: &str = "1000000000000000";
    pub(crate) const RELEASE: &str = "2000000000000000";

    pub(crate) fn id(n: u32) -> String {
        format!("{n:016x}")
    }

    pub(crate) fn book() -> NoteBook {
        let lists = vec![
            NoteList {
                id: GENERAL.into(),
                name: "General".into(),
            },
            NoteList {
                id: RELEASE.into(),
                name: "Release".into(),
            },
        ];
        NoteBook::mended(lists, Vec::new(), None, || unreachable!()).0
    }

    /// The texts of a list's open notes, from the top.
    pub(crate) fn order(book: &NoteBook, list: &str) -> Vec<String> {
        book.in_place(list, "")
            .into_iter()
            .filter(|n| n.is_open())
            .map(|n| n.text.clone())
            .collect()
    }

    pub(crate) fn with_notes(texts: &[&str]) -> NoteBook {
        let mut book = book();
        // added bottom first, so they read top to bottom as given
        for (n, text) in texts.iter().rev().enumerate() {
            book.add(id(n as u32 + 1), GENERAL, (*text).into(), 1)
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

    #[test]
    fn a_count_tells_open_and_done_notes_apart() {
        assert_eq!(book().count(), NotesCount::default());
        let mut book = with_notes(&["a", "b"]);
        book.add(id(9), RELEASE, "c".into(), 9).unwrap();
        book.set_status(&id_of(&book, "a"), NoteStatus::Done, 10)
            .unwrap();
        book.set_status(&id_of(&book, "b"), NoteStatus::ToConfirm, 10)
            .unwrap();
        assert_eq!(book.count(), NotesCount { open: 2, done: 1 });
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
                status: NoteStatus::InProgress,
                ..moved.clone()
            },
            Note {
                since: 7,
                ..moved.clone()
            },
            Note {
                list: RELEASE.into(),
                ..moved.clone()
            },
        ];
        for note in changed {
            book.replace(moved.clone());
            assert_eq!(book.replace(note), Touched::Note(a.id.clone()));
        }
    }

    #[test]
    fn a_project_without_lists_gets_one_and_strays_join_it() {
        let stray = test_note(&id(1), "9999999999999999", "orphan");
        let first = || NoteList {
            id: GENERAL.into(),
            name: "General".into(),
        };
        let (book, touched) = NoteBook::mended(Vec::new(), vec![stray], None, first);
        assert_eq!(book.lists[0].name, "General");
        assert_eq!(book.notes[0].list, GENERAL);
        assert_eq!(book.open_list, GENERAL);
        assert_eq!(touched, vec![Touched::Lists, Touched::Note(id(1))]);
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
                ..test_note(&id(1), GENERAL, "")
            })
        };
        assert!(marked(&id(2), &id(3)).is_ok());
        assert!(marked("../2", &id(3)).is_err());
        assert!(marked(&id(2), "../3").is_err());
        assert!(marked(&id(2), &id(2)).is_err());
    }

    #[test]
    fn a_list_open_that_is_gone_opens_the_first() {
        let lists = book().lists;
        let (book, touched) =
            NoteBook::mended(lists, Vec::new(), Some("gone".into()), || unreachable!());
        assert_eq!(book.open_list, GENERAL);
        assert!(touched.is_empty());
    }
}
