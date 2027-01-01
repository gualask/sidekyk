//! A book's changes to its notes: written, given a status, moved, deleted, restored, and taken in
//! from another book or given to it.

use super::super::contracts::{Note, NoteStatus, Place, Subtask};
use super::super::status::{by_place, Statuses};
use super::subtasks::checked_count;
use super::{above, below, checked_note, checked_text, missing, NoteBook, Touched};

/// Below this gap between two positions, a note moved between them renumbers the book instead.
const MIN_GAP: f64 = 1e-9;

impl NoteBook {
    /// A note written on top of the others with its sub-tasks, its record begun with `status`
    /// (`begun`).
    pub(in crate::notes::domain) fn add(
        &mut self,
        id: String,
        text: String,
        status: NoteStatus,
        subtasks: Vec<Subtask>,
        now: u64,
    ) -> anyhow::Result<(Note, Vec<Touched>)> {
        checked_text(&text)?;
        checked_count(subtasks.len())?;
        subtasks.iter().try_for_each(|s| checked_text(&s.text))?;
        let note = Note {
            id,
            position: self.top_position(None),
            text,
            edited: now,
            statuses: Statuses::begun(self.begun(status), now),
            images: Vec::new(),
            subtasks,
        };
        self.notes.push(note.clone());
        let touched = vec![Touched::Note(note.id.clone())];
        Ok((note, touched))
    }

    /// Gives a note a status begun at `since`, in the place it has (`Statuses::give`).
    pub(in crate::notes::domain) fn set_status(
        &mut self,
        id: &str,
        status: NoteStatus,
        since: u64,
    ) -> anyhow::Result<(Note, Vec<Touched>)> {
        self.change_statuses(id, |statuses| statuses.give(status, since))
    }

    /// Takes off the status a note began at `since`, while it is the last (undo).
    pub(in crate::notes::domain) fn undo_status(
        &mut self,
        id: &str,
        since: u64,
    ) -> anyhow::Result<(Note, Vec<Touched>)> {
        self.change_statuses(id, |statuses| statuses.take_back(since))
    }

    fn change_statuses(
        &mut self,
        id: &str,
        change: impl FnOnce(&mut Statuses) -> bool,
    ) -> anyhow::Result<(Note, Vec<Touched>)> {
        let note = self.note_mut(id)?;
        if !change(&mut note.statuses) {
            return Ok((note.clone(), Vec::new()));
        }
        Ok((note.clone(), vec![Touched::Note(id.into())]))
    }

    /// Puts a note at `place`. Usually only the note changes; when there is no room left between
    /// its neighbors, the book is renumbered and every note of it comes back.
    pub(in crate::notes::domain) fn place(
        &mut self,
        id: &str,
        place: &Place,
    ) -> anyhow::Result<Vec<Touched>> {
        self.find(id)?;
        self.put_at(self.places(id, place)?)
    }

    /// The positions that put `id`, a note here or one to come, at `place`: its own, or every
    /// note's when no room is left there.
    pub(super) fn places(&self, id: &str, place: &Place) -> anyhow::Result<Vec<(String, f64)>> {
        let others = self.in_place(Some(id));
        let index = match place {
            Place::Top => 0,
            Place::Bottom => others.len(),
            Place::After(after) => {
                let above = others.iter().position(|n| &n.id == after);
                above.ok_or_else(missing)? + 1
            }
        };
        let previous = index.checked_sub(1).map(|i| others[i].position);
        let next = others.get(index).map(|n| n.position);
        if let Some(position) = position_between(previous, next) {
            return Ok(vec![(id.into(), position)]);
        }
        let mut order: Vec<String> = others.iter().map(|n| n.id.clone()).collect();
        order.insert(index, id.into());
        Ok(order.into_iter().zip((0..).map(f64::from)).collect())
    }

    /// The notes given put at the position each comes with.
    pub(super) fn put_at(&mut self, places: Vec<(String, f64)>) -> anyhow::Result<Vec<Touched>> {
        let mut touched = Vec::with_capacity(places.len());
        for (id, position) in places {
            self.note_mut(&id)?.position = position;
            touched.push(Touched::Position(id));
        }
        Ok(touched)
    }

    /// Puts a note that was deleted, moved or made a sub-task back in the place it had, with the
    /// record it had (undo, `take_back`, `entering`).
    pub(in crate::notes::domain) fn restore(
        &mut self,
        was: Note,
        now: u64,
    ) -> anyhow::Result<Vec<Touched>> {
        checked_note(&was)?;
        let (note, gave) = self.take_back(was, false, now);
        let note = self.entering(note, now);
        let mut touched = vec![self.replace(note)];
        touched.extend(gave);
        Ok(touched)
    }

    /// Takes out of here what became of `was`, a note, and gives it as it goes back where it was
    /// (undo): with what was written since, in it or in the sub-task it was made; as it was, once
    /// gone. A note still here keeps the record it has by now with `record_kept`.
    pub(in crate::notes::domain) fn take_back(
        &mut self,
        was: Note,
        record_kept: bool,
        now: u64,
    ) -> (Note, Vec<Touched>) {
        if let Some(here) = self.note(&was.id).cloned() {
            let gave = self.take_out(&was.id);
            let statuses = if record_kept {
                here.statuses
            } else {
                was.statuses
            };
            let note = Note {
                position: was.position,
                statuses,
                ..here
            };
            return (note, gave);
        }
        let Some((made, gave)) = self.take_subtask(&was.id, now) else {
            return (was, Vec::new());
        };
        let note = Note {
            text: made.text,
            images: made.images,
            ..was
        };
        (note, vec![gave])
    }

    pub(in crate::notes::domain) fn delete(&mut self, id: &str) -> anyhow::Result<Vec<Touched>> {
        let touched = self.take_out(id);
        if touched.is_empty() {
            return Err(missing());
        }
        Ok(touched)
    }

    /// Takes in a note moved from another book, with its id: on top of the others (`entering`).
    pub(in crate::notes::domain) fn receive(
        &mut self,
        note: Note,
        now: u64,
    ) -> anyhow::Result<(Note, Vec<Touched>)> {
        checked_note(&note)?;
        let position = self.top_position(Some(&note.id));
        let note = self.entering(Note { position, ..note }, now);
        let touched = vec![self.replace(note.clone())];
        Ok((note, touched))
    }

    /// Takes in every note of another project, below its own in their order.
    pub(in crate::notes::domain) fn put_below(
        &mut self,
        mut notes: Vec<Note>,
    ) -> anyhow::Result<Vec<Touched>> {
        let mut last = self.in_place(None).last().map(|n| n.position);
        let mut touched = Vec::with_capacity(notes.len());
        notes.sort_by(by_place);
        for note in notes {
            checked_note(&note)?;
            let position = below(last);
            last = Some(position);
            touched.push(self.replace(Note { position, ..note }));
        }
        Ok(touched)
    }

    /// Takes a note out, if it is still there.
    pub(in crate::notes::domain) fn take_out(&mut self, id: &str) -> Vec<Touched> {
        let before = self.notes.len();
        self.notes.retain(|n| n.id != id);
        if self.notes.len() == before {
            return Vec::new();
        }
        vec![Touched::Note(id.into())]
    }
}

/// The position between a note's new neighbors, either absent at an end of the book; none when no
/// room is left between them. The page places a note the same way before the answer
/// (`positionAfter` in `src/modules/notes/domain/notes.ts`).
fn position_between(previous: Option<f64>, next: Option<f64>) -> Option<f64> {
    match (previous, next) {
        (None, first) => Some(above(first)),
        (last, None) => Some(below(last)),
        (Some(previous), Some(next)) => {
            let middle = previous + (next - previous) / 2.0;
            (next - previous > MIN_GAP && middle > previous && middle < next).then_some(middle)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::super::tests::*;
    use super::*;
    use crate::notes::domain::NotePart;
    use crate::shared::error::{user_facing_code, UserFacingErrorCode};

    fn after(id: &str) -> Place {
        Place::After(id.into())
    }

    /// Gives a note a status, at a time of no interest.
    fn give(book: &mut NoteBook, id: &str, status: NoteStatus) {
        book.set_status(id, status, 5).unwrap();
    }

    #[test]
    fn a_new_note_goes_on_top_begun_with_its_status() {
        let mut book = with_notes(&["b", "c"]);
        let (a, _) = book
            .add(id(9), "a".into(), NoteStatus::InProgress, Vec::new(), 5)
            .unwrap();
        assert_eq!(order(&book), ["a", "b", "c"]);
        assert_eq!(a.statuses, Statuses::begun(NoteStatus::InProgress, 5));
    }

    #[test]
    fn a_new_note_goes_over_the_done_ones_too() {
        let mut book = with_notes(&["a", "b"]);
        let a = id_of(&book, "a");
        give(&mut book, &a, NoteStatus::Done);
        book.add(id(9), "new".into(), NoteStatus::Todo, Vec::new(), 5)
            .unwrap();
        give(&mut book, &a, NoteStatus::Todo);
        assert_eq!(order(&book), ["new", "a", "b"]);
    }

    #[test]
    fn a_note_goes_right_after_another_on_top_or_at_the_bottom_alone() {
        let mut book = with_notes(&["a", "b", "c", "d"]);
        let [a, c, d] = ["a", "c", "d"].map(|text| id_of(&book, text));
        let touched = book.place(&d, &after(&a)).unwrap();
        assert_eq!(order(&book), ["a", "d", "b", "c"]);
        assert_eq!(touched, vec![Touched::Position(d)]);

        book.place(&a, &after(&c)).unwrap();
        assert_eq!(order(&book), ["d", "b", "c", "a"]);
        book.place(&a, &Place::Top).unwrap();
        assert_eq!(order(&book), ["a", "d", "b", "c"]);
        book.place(&a, &Place::Bottom).unwrap();
        assert_eq!(order(&book), ["d", "b", "c", "a"]);
    }

    #[test]
    fn a_note_goes_right_after_one_of_another_column_done_ones_included() {
        let mut book = with_notes(&["a", "b", "c", "d"]);
        let [a, b, d] = ["a", "b", "d"].map(|text| id_of(&book, text));
        give(&mut book, &a, NoteStatus::InProgress);
        give(&mut book, &b, NoteStatus::Done);
        // right after `a`, so before the done one too, open again
        book.place(&d, &after(&a)).unwrap();
        give(&mut book, &b, NoteStatus::Todo);
        assert_eq!(order(&book), ["a", "d", "b", "c"]);
    }

    #[test]
    fn a_note_follows_only_another_one_there() {
        let mut book = with_notes(&["a", "b"]);
        let a = id_of(&book, "a");
        let before = book.clone();
        for other in [a.as_str(), "gone"] {
            let error = book.place(&a, &after(other)).unwrap_err();
            assert_eq!(
                user_facing_code(&error),
                Some(UserFacingErrorCode::NoteMissing)
            );
        }
        assert_eq!(book, before);
    }

    #[test]
    fn without_room_between_two_notes_the_book_is_renumbered_whole() {
        let mut book = with_notes(&["a", "b", "done", "c"]);
        let [a, b, done, c] = ["a", "b", "done", "c"].map(|text| id_of(&book, text));
        for (id, position) in [(&a, -7.0), (&b, -7.0 + 1e-12), (&done, -6.0), (&c, -5.0)] {
            book.note_mut(id).unwrap().position = position;
        }
        give(&mut book, &done, NoteStatus::Done);
        let touched = book.place(&c, &after(&a)).unwrap();
        assert_eq!(touched, [a, c, b, done].map(Touched::Position));
        let places: Vec<(&str, f64)> = book
            .in_place(None)
            .iter()
            .map(|n| (n.text.as_str(), n.position))
            .collect();
        assert_eq!(places, [("a", 0.0), ("c", 1.0), ("b", 2.0), ("done", 3.0)]);
    }

    #[test]
    fn a_note_keeps_its_place_whatever_its_status() {
        let mut book = with_notes(&["a", "b", "c"]);
        let b = book.note(&id_of(&book, "b")).unwrap().clone();
        let mut statuses = b.statuses.clone();
        for (status, since) in [
            (NoteStatus::InProgress, 7),
            (NoteStatus::Question, 8),
            (NoteStatus::ToConfirm, 9),
            (NoteStatus::Done, 10),
            (NoteStatus::Todo, 11),
        ] {
            let (note, touched) = book.set_status(&b.id, status, since).unwrap();
            statuses.give(status, since);
            let expected = Note {
                statuses: statuses.clone(),
                ..b.clone()
            };
            assert_eq!(note, expected);
            assert_eq!(touched, vec![Touched::Note(b.id.clone())]);
        }
        assert_eq!(order(&book), ["a", "b", "c"]);
    }

    #[test]
    fn a_status_undone_gives_back_the_one_before_unless_another_came_since() {
        let mut book = with_notes(&["a"]);
        let a = book.notes[0].clone();
        book.set_status(&a.id, NoteStatus::Done, 7).unwrap();
        let (note, touched) = book.undo_status(&a.id, 7).unwrap();
        assert_eq!(
            (note, touched),
            (a.clone(), vec![Touched::Note(a.id.clone())])
        );

        book.set_status(&a.id, NoteStatus::Done, 8).unwrap();
        book.set_status(&a.id, NoteStatus::ToConfirm, 9).unwrap();
        let (note, touched) = book.undo_status(&a.id, 8).unwrap();
        assert_eq!((note.status(), touched), (NoteStatus::ToConfirm, vec![]));
    }

    #[test]
    fn a_missing_note_is_named_as_such() {
        let mut book = empty();
        for error in [
            book.undo_status("gone", 1).unwrap_err(),
            book.set_status("gone", NoteStatus::Done, 1).unwrap_err(),
            book.delete("gone").unwrap_err(),
        ] {
            assert_eq!(
                user_facing_code(&error),
                Some(UserFacingErrorCode::NoteMissing)
            );
        }
    }

    #[test]
    fn the_status_a_note_has_already_writes_nothing() {
        let mut book = with_notes(&["a"]);
        let a = id_of(&book, "a");
        let (note, touched) = book.set_status(&a, NoteStatus::Todo, 5).unwrap();
        assert_eq!((note.since(), touched), (1, Vec::new()));
    }

    #[test]
    fn a_deleted_note_comes_back_as_it_was() {
        let mut book = with_notes(&["a", "b"]);
        let a = book.note(&id_of(&book, "a")).unwrap().clone();
        book.delete(&a.id).unwrap();
        assert_eq!(order(&book), ["b"]);
        book.restore(a.clone(), 5).unwrap();
        assert_eq!(order(&book), ["a", "b"]);
        assert_eq!(book.find(&a.id).unwrap(), &a);
    }

    #[test]
    fn an_undo_of_a_note_still_there_keeps_what_was_written_since() {
        let mut book = with_notes(&["a", "b"]);
        let a = book.note(&id_of(&book, "a")).unwrap().clone();
        book.set_text(&NotePart::own(&a.id), "a, then more".into(), 5)
            .unwrap();
        give(&mut book, &a.id, NoteStatus::Done);
        book.place(&a.id, &Place::Bottom).unwrap();
        let since = book.note(&a.id).unwrap().clone();

        // moved to a book with statuses, those given there stay
        let (kept, _) = book.clone().take_back(a.clone(), true, 6);
        let position = a.position;
        assert_eq!(kept, Note { position, ..since });
        book.restore(a.clone(), 6).unwrap();
        let expected = Note {
            text: "a, then more".into(),
            edited: 5,
            ..a
        };
        assert_eq!(book.notes.len(), 2);
        assert_eq!(book.find(&expected.id).unwrap(), &expected);
    }

    #[test]
    fn a_note_restored_with_a_foreign_id_is_refused() {
        let mut book = with_notes(&["a"]);
        let mut a = book.notes[0].clone();
        a.id = "../../escape".into();
        assert!(book.restore(a, 5).is_err());
    }

    #[test]
    fn another_book_s_notes_go_below_in_their_order_the_done_ones_in_their_place() {
        let mut giving = with_notes(&["one", "two", "three"]);
        let two = id_of(&giving, "two");
        giving.set_status(&two, NoteStatus::Done, 5).unwrap();
        let mut taking = empty();
        taking
            .add(id(9), "theirs".into(), NoteStatus::Todo, Vec::new(), 1)
            .unwrap();
        taking.put_below(giving.notes).unwrap();
        assert_eq!(order(&taking), ["theirs", "one", "three"]);
        taking.undo_status(&two, 5).unwrap();
        assert_eq!(order(&taking), ["theirs", "one", "two", "three"]);
    }
}
