//! What tests build notes from.

use super::contracts::{Note, NoteStatus};

/// A note to do at the top of `list`, written at time 0, without images; tests change the rest.
pub(crate) fn test_note(id: &str, list: &str, text: &str) -> Note {
    Note {
        id: id.into(),
        list: list.into(),
        position: 0.0,
        text: text.into(),
        edited: 0,
        status: NoteStatus::Todo,
        since: 0,
        images: Vec::new(),
    }
}

/// `note`, done at `at`.
pub(crate) fn done_at(note: Note, at: u64) -> Note {
    Note {
        status: NoteStatus::Done,
        since: at,
        ..note
    }
}
