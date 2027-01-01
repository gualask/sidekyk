//! What tests build notes from.

use super::contracts::{Note, NoteStatus, Subtask, SubtaskStatus};
use super::status::Statuses;

/// A note to do on top of its book, written at time 0, without images nor sub-tasks; tests change
/// the rest.
pub(crate) fn test_note(id: &str, text: &str) -> Note {
    Note {
        id: id.into(),
        position: 0.0,
        text: text.into(),
        edited: 0,
        statuses: Statuses::begun(NoteStatus::Todo, 0),
        images: Vec::new(),
        subtasks: Vec::new(),
    }
}

/// A sub-task to do, without images.
pub(crate) fn test_subtask(id: &str, text: &str) -> Subtask {
    Subtask {
        id: id.into(),
        text: text.into(),
        status: SubtaskStatus::Todo,
        images: Vec::new(),
    }
}

/// `note`, done at `at`.
pub(crate) fn done_at(note: Note, at: u64) -> Note {
    Note {
        statuses: Statuses::begun(NoteStatus::Done, at),
        ..note
    }
}
