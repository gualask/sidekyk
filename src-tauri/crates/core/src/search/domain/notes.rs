//! The palette's notes and their sub-tasks, in the project searched or in every book at all
//! projects: by the words typed, anywhere in a text (fuzzy letters over a whole one would match
//! almost any).

use std::cmp::Reverse;

use super::contracts::{FoundSubtask, NoteMatch, Snippet};
use crate::notes::domain::{board_order, note_title, BookNotes, Note, Subtask, SubtaskStatus};
use crate::project_folder::domain::search::rank::{Ranker, Texts};

/// At most this many notes and sub-tasks go back.
pub(super) const NOTE_LIMIT: usize = 50;
/// Around what was found in a text, the characters shown before and after it.
const BEFORE: usize = 24;
const AFTER: usize = 48;
/// The least text looked for inside notes: one letter is in every note.
const MIN_QUERY: usize = 2;

/// The UTF-16 length of some characters, as the frontend counts offsets.
fn utf16(chars: &[char]) -> u32 {
    chars.iter().map(|c| c.len_utf16() as u32).sum()
}

/// The part of `text` around its characters `at..at + len` on one line, `…` where cut, and where
/// they are in that part.
fn snippet(text: &str, at: usize, len: usize) -> Snippet {
    let chars: Vec<char> = text.chars().collect();
    let start = at.saturating_sub(BEFORE);
    let end = (at + len + AFTER).min(chars.len());
    // whitespace, line breaks included, as single spaces; the match's offsets follow
    let mut shown = Vec::new();
    let mut found = [0, 0];
    if start > 0 {
        shown.push('…');
    }
    for (i, &c) in chars.iter().enumerate().take(end).skip(start) {
        if i == at {
            found[0] = utf16(&shown);
        }
        if !c.is_whitespace() {
            shown.push(c);
        } else if !shown.last().is_some_and(|l: &char| l.is_whitespace()) {
            shown.push(' ');
        }
        if i + 1 == at + len {
            found[1] = utf16(&shown);
        }
    }
    if end < chars.len() {
        shown.push('…');
    }
    Snippet {
        text: shown.into_iter().collect(),
        highlights: vec![found],
    }
}

/// The first run of characters the query matched in a text: where it starts, and how long it is.
fn first_run(matched: &[u32]) -> Option<(usize, usize)> {
    let at = *matched.first()?;
    let len = (at..)
        .zip(matched)
        .take_while(|(want, &got)| *want == got)
        .count();
    Some((at as usize, len))
}

/// A text the words are looked for in: a note's, or that of one of its sub-tasks.
#[derive(Clone, Copy)]
struct Searched<'a> {
    note: &'a Note,
    subtask: Option<&'a Subtask>,
}

/// What comes first among equal scores: whether it is done, then whether it is a sub-task.
type Rank = (bool, bool);

impl<'a> Searched<'a> {
    fn text(self) -> &'a str {
        self.subtask.map_or(&self.note.text, |s| &s.text)
    }

    /// A sub-task is done when it or its note is.
    fn rank(self) -> Rank {
        let done = self
            .subtask
            .is_some_and(|s| s.status == SubtaskStatus::Done);
        (done || !self.note.is_open(), self.subtask.is_some())
    }
}

/// The notes and sub-tasks of a book holding every word typed, best first. Equal scores: open
/// before done, a note before a sub-task, then the user's order. Each shows its first line, with
/// the words in it, or else the part around the first word.
pub fn search_notes(query: &str, book: &str, notes: &[Note]) -> Vec<NoteMatch> {
    let found = found_in(query, book, notes);
    found.into_iter().map(|(note, _)| note).collect()
}

/// The best `NOTE_LIMIT` notes and sub-tasks of every book, best first. Equal scores: as in one
/// book, but the books' order (the Inbox first, then the projects as their rows) before each
/// book's own.
pub fn search_every_book(query: &str, books: &[BookNotes]) -> Vec<NoteMatch> {
    let mut notes = Vec::new();
    for (place, found) in books.iter().enumerate() {
        // a book's best `NOTE_LIMIT` hold all of its own among the best of all
        notes.extend(
            found_in(query, found.book.key(), found.notes)
                .into_iter()
                .enumerate()
                .map(|(index, (note, rank))| (note, rank, place, index)),
        );
    }
    notes.sort_unstable_by_key(|&(ref note, rank, place, index)| {
        (Reverse(note.score), rank, place, index)
    });
    notes.truncate(NOTE_LIMIT);
    notes.into_iter().map(|(note, ..)| note).collect()
}

/// `search_notes`, each with its rank among equal scores.
fn found_in(query: &str, book: &str, notes: &[Note]) -> Vec<(NoteMatch, Rank)> {
    let query = query.trim();
    if query.chars().count() < MIN_QUERY {
        return Vec::new();
    }
    let mut ordered: Vec<&Note> = notes.iter().collect();
    ordered.sort_by(|a, b| board_order(a, b));
    let mut searched: Vec<Searched> = Vec::with_capacity(notes.len());
    for note in ordered {
        let subtasks = note.subtasks.iter().map(Some);
        let parts = std::iter::once(None).chain(subtasks);
        searched.extend(parts.map(|subtask| Searched { note, subtask }));
    }
    // stable: the user's order within a rank
    searched.sort_by_key(|text| text.rank());
    let mut words = Ranker::new(query, Texts::Prose);
    let texts: Vec<&str> = searched.iter().map(|s| s.text()).collect();
    let (best, _) = words.best(&texts, NOTE_LIMIT);
    best.into_iter()
        .map(|found| {
            let text = searched[found.index];
            (shown(&mut words, book, text, found.score), text.rank())
        })
        .collect()
}

/// A note or a sub-task found, as the palette shows it: its title with the words in it, or else the
/// part around the first word, with every word that part shows.
fn shown(words: &mut Ranker, book: &str, searched: Searched, score: u32) -> NoteMatch {
    let Searched { note, subtask } = searched;
    let text = searched.text();
    let mut found = NoteMatch {
        book: book.into(),
        id: note.id.clone(),
        subtask: subtask.map(|subtask| FoundSubtask {
            id: subtask.id.clone(),
            note_title: note_title(&note.text),
        }),
        title: note_title(text),
        score,
        highlights: Vec::new(),
        snippet: None,
    };
    if let Some(highlights) = words.highlights(&found.title) {
        found.highlights = highlights;
    } else if let Some((at, len)) = words.matched(text).as_deref().and_then(first_run) {
        // every word the part shows, or the first alone
        let mut part = snippet(text, at, len);
        if let Some(highlights) = words.highlights(&part.text) {
            part.highlights = highlights;
        }
        found.snippet = Some(part);
    }
    found
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::notes::domain::{
        done_at, test_note, test_subtask, Book, NoteStatus, Statuses, INBOX_BOOK,
    };

    fn note(id: &str, position: f64, text: &str) -> Note {
        Note {
            position,
            ..test_note(id, text)
        }
    }

    fn search(query: &str, notes: &[Note]) -> Vec<NoteMatch> {
        search_notes(query, "/dev/shop", notes)
    }

    fn notes() -> Vec<Note> {
        vec![
            note("b", 1.0, "Wide scrollbar setting"),
            note(
                "a",
                0.0,
                "\n  Watcher plan\n\n1. coalesce events per directory",
            ),
            done_at(note("d", 2.0, "Old idea about the watcher"), 5),
        ]
    }

    #[test]
    fn notes_match_by_the_words_in_their_first_line_or_their_text() {
        let found = search("watcher", &notes());
        let ids: Vec<&str> = found.iter().map(|n| n.id.as_str()).collect();
        // both first lines hold it; the open one first
        assert_eq!(ids, ["a", "d"]);
        assert_eq!(found[0].title, "Watcher plan");
        assert_eq!(found[0].highlights, vec![[0, 7]]);

        let found = search("dir per", &notes());
        assert_eq!(found.len(), 1);
        let snippet = found[0].snippet.as_ref().unwrap();
        // cut before, line breaks as spaces, nothing cut after
        assert!(snippet.text.starts_with('…'), "{}", snippet.text);
        assert!(snippet.text.ends_with(" 1. coalesce events per directory"));
        let shown: Vec<u16> = snippet.text.encode_utf16().collect();
        let words: Vec<String> = snippet
            .highlights
            .iter()
            .map(|&[start, end]| String::from_utf16(&shown[start as usize..end as usize]).unwrap())
            .collect();
        assert_eq!(words, ["per", "dir"]);
    }

    #[test]
    fn a_word_without_its_accent_finds_the_part_of_the_note_where_it_is() {
        let mut notes = notes();
        notes.push(note("c", 3.0, "Menu\nthe café opens late"));
        let found = search("cafe", &notes);
        let snippet = found[0].snippet.as_ref().unwrap();
        assert_eq!(snippet.text, "Menu the café opens late");
        assert_eq!(snippet.highlights, vec![[9, 13]]);
    }

    #[test]
    fn letters_scattered_over_a_note_do_not_match_it() {
        // s…e…e…d over "Wide scrollbar setting": no word of it
        assert!(search("seed", &notes()).is_empty());
    }

    #[test]
    fn one_letter_is_not_looked_for_inside_notes() {
        // a letter every note holds
        let found = search("e", &notes());
        assert!(found.is_empty(), "{found:?}");
    }

    fn with_subtasks(note: Note, subtasks: Vec<Subtask>) -> Note {
        Note { subtasks, ..note }
    }

    fn done(subtask: Subtask) -> Subtask {
        Subtask {
            status: SubtaskStatus::Done,
            ..subtask
        }
    }

    #[test]
    fn a_sub_task_is_found_by_its_own_text_and_says_its_note() {
        let notes = [with_subtasks(
            note("a", 0.0, "Watcher plan\nby folder"),
            vec![
                test_subtask("s1", "Coalesce the events\nper directory"),
                test_subtask("s2", "Log them"),
            ],
        )];
        let found = search("events", &notes);
        assert_eq!(found.len(), 1);
        assert_eq!((found[0].id.as_str(), found[0].score > 0), ("a", true));
        assert_eq!(
            found[0].subtask,
            Some(FoundSubtask {
                id: "s1".into(),
                note_title: "Watcher plan".into(),
            })
        );
        assert_eq!(found[0].title, "Coalesce the events");
        assert_eq!(found[0].highlights, vec![[13, 19]]);
        // in its description, the part around it; words of two texts find neither
        let part = search("directory", &notes).remove(0).snippet.unwrap();
        assert_eq!(part.text, "Coalesce the events per directory");
        assert!(search("watcher events", &notes).is_empty());
    }

    #[test]
    fn equal_notes_and_sub_tasks_open_first_then_the_notes_in_the_user_s_order() {
        let parts = |prefix: &str| {
            vec![
                done(test_subtask(&format!("{prefix}1"), "plan")),
                test_subtask(&format!("{prefix}2"), "plan"),
                test_subtask(&format!("{prefix}3"), "plan"),
            ]
        };
        let notes = [
            with_subtasks(done_at(note("closed", 0.0, "plan"), 5), parts("c")),
            with_subtasks(note("second", 2.0, "plan"), parts("s")),
            with_subtasks(note("first", 1.0, "plan"), parts("f")),
        ];
        let found = search("plan", &notes);
        let ids: Vec<&str> = found
            .iter()
            .map(|n| n.subtask.as_ref().map_or(n.id.as_str(), |s| s.id.as_str()))
            .collect();
        assert_eq!(
            ids,
            [
                // open: the notes, then the sub-tasks
                "first", "second", "f2", "f3", "s2", "s3",
                // done: the note, then the sub-tasks done, by themselves or with it
                "closed", "f1", "s1", "c1", "c2", "c3",
            ]
        );
    }

    /// The books as the store hands them over.
    fn books<'a>(books: &'a [(Book, Vec<Note>)]) -> Vec<BookNotes<'a>> {
        books
            .iter()
            .map(|(book, notes)| BookNotes { book, notes })
            .collect()
    }

    fn project(id: &str) -> Book {
        Book::Project {
            id: id.into(),
            name: id.into(),
        }
    }

    #[test]
    fn every_book_is_searched_equal_notes_open_first_in_the_books_order() {
        // a question of the shop's waits for the user: open, as the others not done
        let shop = vec![
            done_at(note("d", 0.0, "Watcher plan"), 5),
            Note {
                statuses: Statuses::begun(NoteStatus::Question, 0),
                subtasks: vec![test_subtask("s", "Watcher plan")],
                ..note("a", 1.0, "Watcher plan")
            },
        ];
        let all = [
            (Book::Inbox, vec![note("i", 0.0, "Watcher plan")]),
            (project("shop"), shop),
            (project("docs"), vec![note("x", 0.0, "Watcher plan")]),
        ];
        let found = search_every_book("watcher", &books(&all));
        let found: Vec<(&str, &str, bool)> = found
            .iter()
            .map(|n| (n.book.as_str(), n.id.as_str(), n.subtask.is_some()))
            .collect();
        assert_eq!(
            found,
            [
                (INBOX_BOOK, "i", false),
                ("shop", "a", false),
                ("docs", "x", false),
                ("shop", "a", true),
                ("shop", "d", false)
            ]
        );
    }

    #[test]
    fn every_book_gives_the_best_notes_of_all() {
        let crowded = |prefix: &str| -> Vec<Note> {
            (0..NOTE_LIMIT)
                .map(|i| note(&format!("{prefix}{i}"), i as f64, "a plain note"))
                .collect()
        };
        let mut best = crowded("b");
        best[NOTE_LIMIT - 1].text = "note".into();
        let all = [(Book::Inbox, crowded("p")), (project("shop"), best)];
        let found = search_every_book("note", &books(&all));
        assert_eq!(found.len(), NOTE_LIMIT);
        // the note that is the word typed alone, last of the last book, comes first
        assert_eq!(found[0].id, format!("b{}", NOTE_LIMIT - 1));
    }
}
