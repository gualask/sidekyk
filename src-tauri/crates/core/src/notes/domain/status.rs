//! What a note's status decides: whether it is open, its column on the board, the order of a
//! list's notes, and when it began. The page shows a change before the backend answers, by the
//! same rules (`src/modules/notes/domain/status.ts`).

use std::cmp::Ordering;

use super::contracts::{Note, NoteStatus};

/// A column of a list's board.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum Column {
    Todo,
    InProgress,
    Review,
    Done,
}

impl Column {
    /// Every one, in the board's order.
    pub(super) const ALL: [Self; 4] = [Self::Todo, Self::InProgress, Self::Review, Self::Done];
}

impl NoteStatus {
    /// Every one, in the board's order.
    pub const ALL: [Self; 5] = [
        Self::Todo,
        Self::InProgress,
        Self::Question,
        Self::ToConfirm,
        Self::Done,
    ];

    pub(super) fn column(self) -> Column {
        match self {
            Self::Todo => Column::Todo,
            Self::InProgress => Column::InProgress,
            Self::Question | Self::ToConfirm => Column::Review,
            Self::Done => Column::Done,
        }
    }

    /// Whether a note with it is still to do: open until done.
    pub(super) fn is_open(self) -> bool {
        self != Self::Done
    }
}

impl Note {
    pub fn is_open(&self) -> bool {
        self.status.is_open()
    }

    /// Gives it a status begun at `since`; the one it has already changes nothing, its start
    /// included. Whether it changed.
    pub(super) fn set_status(&mut self, status: NoteStatus, since: u64) -> bool {
        if self.status == status {
            return false;
        }
        self.status = status;
        self.since = since;
        true
    }
}

/// By place, whatever the status: the one order a list has.
pub(super) fn by_place(a: &Note, b: &Note) -> Ordering {
    a.position.total_cmp(&b.position)
}

/// The order a list's notes are shown in: the open ones by place, then the done ones, the last
/// done first.
pub fn list_order(a: &Note, b: &Note) -> Ordering {
    match (a.is_open(), b.is_open()) {
        (true, true) => by_place(a, b),
        (true, false) => Ordering::Less,
        (false, true) => Ordering::Greater,
        (false, false) => b.since.cmp(&a.since),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::notes::domain::{done_at, test_note};

    #[test]
    fn a_list_s_open_notes_go_by_place_and_the_last_done_comes_first_after_them() {
        let note = |id: &str, position: f64| Note {
            position,
            ..test_note(id, "l1", "")
        };
        let waiting = Note {
            status: NoteStatus::Question,
            since: 30,
            ..note("waiting", 1.5)
        };
        let mut notes = [
            done_at(note("done first", 0.0), 10),
            note("below", 2.0),
            waiting,
            done_at(note("done last", 3.0), 20),
            note("top", 1.0),
        ];
        notes.sort_by(list_order);
        let ids: Vec<&str> = notes.iter().map(|n| n.id.as_str()).collect();
        assert_eq!(ids, ["top", "waiting", "below", "done last", "done first"]);
    }

    #[test]
    fn a_status_given_again_keeps_when_it_began() {
        let mut note = test_note("a", "l1", "");
        assert!(note.set_status(NoteStatus::InProgress, 5));
        assert!(!note.set_status(NoteStatus::InProgress, 9));
        assert_eq!((note.status, note.since), (NoteStatus::InProgress, 5));
        assert!(note.set_status(NoteStatus::ToConfirm, 9));
        assert_eq!(note.since, 9);
    }
}
