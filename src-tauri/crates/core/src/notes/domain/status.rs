//! What a note's status decides: whether it is open, its column on the board, its place among the
//! others, and the record of every status it took. The page shows a change before the backend
//! answers, by the same rules (`src/modules/notes/domain/status.ts`).

use std::cmp::Ordering;

use serde::{Deserialize, Serialize, Serializer};

use super::contracts::{Note, NoteStatus, StatusEntry, SubtaskStatus};

/// A column of a board.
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

    /// What is left of it in a sub-task, which waits for nobody: under way or done, else to do.
    pub(super) fn of_subtask(self) -> SubtaskStatus {
        match self {
            Self::Todo | Self::Question | Self::ToConfirm => SubtaskStatus::Todo,
            Self::InProgress => SubtaskStatus::InProgress,
            Self::Done => SubtaskStatus::Done,
        }
    }

    /// Whether a note with it is still to do: open until done.
    pub(super) fn is_open(self) -> bool {
        self != Self::Done
    }
}

impl SubtaskStatus {
    /// Every one, in the order of the columns.
    pub const ALL: [Self; 3] = [Self::Todo, Self::InProgress, Self::Done];
}

/// The status of a note a sub-task is made: its own.
impl From<SubtaskStatus> for NoteStatus {
    fn from(status: SubtaskStatus) -> Self {
        match status {
            SubtaskStatus::Todo => Self::Todo,
            SubtaskStatus::InProgress => Self::InProgress,
            SubtaskStatus::Done => Self::Done,
        }
    }
}

/// Every status a note took, with when each began, from the one it was made with: the last is its
/// own now. On the wire and on disk a list, refused when empty.
#[derive(Clone, Debug, PartialEq, Eq, Deserialize)]
#[serde(try_from = "Vec<StatusEntry>")]
pub struct Statuses {
    /// Those before, in the order they came.
    past: Vec<StatusEntry>,
    now: StatusEntry,
}

impl Statuses {
    /// The record of a note made with `status` at `since`.
    pub fn begun(status: NoteStatus, since: u64) -> Self {
        Self {
            past: Vec::new(),
            now: StatusEntry { status, since },
        }
    }

    /// Adds a status begun at `since`; the one it has already changes nothing, its start included.
    /// Whether it changed.
    pub(super) fn give(&mut self, status: NoteStatus, since: u64) -> bool {
        if self.now.status == status {
            return false;
        }
        self.past.push(self.now);
        self.now = StatusEntry { status, since };
        true
    }

    /// Takes the last status off if it began at `since` and one is before it (undo): another
    /// given since stays. Whether it changed.
    pub(super) fn take_back(&mut self, since: u64) -> bool {
        if self.now.since != since {
            return false;
        }
        let Some(before) = self.past.pop() else {
            return false;
        };
        self.now = before;
        true
    }
}

impl TryFrom<Vec<StatusEntry>> for Statuses {
    type Error = &'static str;

    fn try_from(mut entries: Vec<StatusEntry>) -> Result<Self, Self::Error> {
        let now = entries.pop().ok_or("a note without a status")?;
        // most notes have had one: they keep no room for others
        entries.shrink_to_fit();
        Ok(Self { past: entries, now })
    }
}

impl Serialize for Statuses {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.collect_seq(self.past.iter().chain([&self.now]))
    }
}

impl Note {
    pub fn status(&self) -> NoteStatus {
        self.statuses.now.status
    }

    /// When its status began.
    pub fn since(&self) -> u64 {
        self.statuses.now.since
    }

    pub fn is_open(&self) -> bool {
        self.status().is_open()
    }
}

/// By place, whatever the status: the one order a board has.
pub(super) fn by_place(a: &Note, b: &Note) -> Ordering {
    a.position.total_cmp(&b.position)
}

/// The order a book's notes are shown in: the open ones by place, then the done ones, the last
/// done first.
pub fn board_order(a: &Note, b: &Note) -> Ordering {
    match (a.is_open(), b.is_open()) {
        (true, true) => by_place(a, b),
        (true, false) => Ordering::Less,
        (false, true) => Ordering::Greater,
        (false, false) => b.since().cmp(&a.since()),
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;
    use crate::notes::domain::{done_at, test_note};

    #[test]
    fn open_notes_go_by_place_and_the_last_done_comes_first_after_them() {
        let note = |id: &str, position: f64| Note {
            position,
            ..test_note(id, "")
        };
        let waiting = Note {
            statuses: Statuses::begun(NoteStatus::Question, 30),
            ..note("waiting", 1.5)
        };
        let mut notes = [
            done_at(note("done first", 0.0), 10),
            note("below", 2.0),
            waiting,
            done_at(note("done last", 3.0), 20),
            note("top", 1.0),
        ];
        notes.sort_by(board_order);
        let ids: Vec<&str> = notes.iter().map(|n| n.id.as_str()).collect();
        assert_eq!(ids, ["top", "waiting", "below", "done last", "done first"]);
    }

    #[test]
    fn a_record_keeps_every_status_with_its_start_and_reads_back() {
        let mut statuses = Statuses::begun(NoteStatus::Todo, 1);
        assert!(statuses.give(NoteStatus::InProgress, 5));
        // the same again keeps when it began
        assert!(!statuses.give(NoteStatus::InProgress, 9));
        assert!(statuses.give(NoteStatus::Todo, 12));
        let wire = json!([
            { "status": "todo", "since": 1 },
            { "status": "in_progress", "since": 5 },
            { "status": "todo", "since": 12 },
        ]);
        assert_eq!(json!(statuses), wire);
        assert_eq!(serde_json::from_value::<Statuses>(wire).unwrap(), statuses);
        assert!(serde_json::from_value::<Statuses>(json!([])).is_err());
    }

    #[test]
    fn only_the_last_status_is_taken_back_and_never_the_first() {
        let mut statuses = Statuses::begun(NoteStatus::Todo, 1);
        let begun = statuses.clone();
        assert!(!statuses.take_back(1));
        statuses.give(NoteStatus::Done, 5);
        let done = statuses.clone();
        // given before the last one: another came since
        assert!(!statuses.take_back(1));
        assert_eq!(statuses, done);
        assert!(statuses.take_back(5));
        assert_eq!(statuses, begun);
    }
}
