//! A book's changes to the sub-tasks of its notes: added, given a status, put in order, deleted; a
//! note made one, and one made a note, keeping id, text and images. Each is a
//! change of the note it is in. One that goes from a note to another touches first the one that
//! receives: a disk failing between leaves it in both (`mended`), never in neither.

use super::super::contracts::{Note, NoteStatus, Place, Subtask, SubtaskStatus};
use super::super::status::Statuses;
use super::{checked_subtask, checked_text, missing, NoteBook, Touched};
use crate::shared::error::{user_facing, UserFacingErrorCode};

/// The most sub-tasks a note takes: its card, opened, renders them all.
pub const MAX_SUBTASKS: usize = 100;

/// Refuses a note more sub-tasks than it takes. An undo is not asked: what it gives back was there.
pub(super) fn checked_count(subtasks: usize) -> anyhow::Result<()> {
    if subtasks > MAX_SUBTASKS {
        return Err(user_facing(UserFacingErrorCode::TooManySubtasks));
    }
    Ok(())
}

/// Why a note, by its id, becomes no sub-task of another.
#[derive(Debug, PartialEq, Eq, thiserror::Error)]
pub(in crate::notes::domain) enum CannotNest {
    #[error("note {0} goes into another one, not into itself")]
    IntoItself(String),
    #[error("note {0} has sub-tasks, so it goes into no other")]
    HasSubtasks(String),
}

impl Note {
    /// Where its sub-task `id` is among them, or `note_missing`.
    pub(super) fn subtask_at(&self, id: &str) -> anyhow::Result<usize> {
        self.held_at(id).ok_or_else(missing)
    }

    /// Where the sub-task `id` is among its own, if it is one.
    pub(super) fn held_at(&self, id: &str) -> Option<usize> {
        self.subtasks.iter().position(|s| s.id == id)
    }

    /// Its sub-tasks changed at `now`.
    fn touched(&mut self, now: u64) -> Touched {
        self.edited = now;
        Touched::Note(self.id.clone())
    }
}

impl NoteBook {
    /// A sub-task added below those of `note`.
    pub(in crate::notes::domain) fn add_subtask(
        &mut self,
        note: &str,
        subtask: Subtask,
        now: u64,
    ) -> anyhow::Result<Vec<Touched>> {
        checked_text(&subtask.text)?;
        let note = self.note_mut(note)?;
        checked_count(note.subtasks.len() + 1)?;
        note.subtasks.push(subtask);
        Ok(vec![note.touched(now)])
    }

    pub(in crate::notes::domain) fn set_subtask_status(
        &mut self,
        note: &str,
        id: &str,
        status: SubtaskStatus,
        now: u64,
    ) -> anyhow::Result<Vec<Touched>> {
        let note = self.note_mut(note)?;
        let at = note.subtask_at(id)?;
        if note.subtasks[at].status == status {
            return Ok(Vec::new());
        }
        note.subtasks[at].status = status;
        Ok(vec![note.touched(now)])
    }

    /// Puts a sub-task of `note` in `into`, the same note or another, right after its sub-task
    /// `after`, or on top.
    pub(in crate::notes::domain) fn place_subtask(
        &mut self,
        note: &str,
        id: &str,
        into: &str,
        after: Option<&str>,
        now: u64,
    ) -> anyhow::Result<Vec<Touched>> {
        let from = self.find(note)?.subtask_at(id)?;
        let others = &self.find(into)?.subtasks;
        if into != note {
            checked_count(others.len() + 1)?;
        }
        let mut others = others.iter().filter(|s| s.id != id);
        let to = match after {
            None => 0,
            Some(after) => others.position(|s| s.id == after).ok_or_else(missing)? + 1,
        };
        if (note, from) == (into, to) {
            return Ok(Vec::new());
        }
        let giver = self.note_mut(note)?;
        let subtask = giver.subtasks.remove(from);
        let gave = giver.touched(now);
        let taker = self.note_mut(into)?;
        taker.subtasks.insert(to, subtask);
        let mut touched = vec![taker.touched(now), gave];
        touched.dedup();
        Ok(touched)
    }

    /// Makes the note `id` the last sub-task of `into`: in progress or done as it was, else to do.
    /// Its record ends. Not every note can (`CannotNest`).
    pub(in crate::notes::domain) fn nest(
        &mut self,
        id: &str,
        into: &str,
        now: u64,
    ) -> anyhow::Result<Vec<Touched>> {
        let note = self.find(id)?;
        checked_nest(note, into)?;
        let subtask = Subtask {
            id: id.into(),
            text: note.text.clone(),
            status: note.status().of_subtask(),
            images: note.images.clone(),
        };
        let mut touched = self.add_subtask(into, subtask, now)?;
        touched.extend(self.take_out(id));
        Ok(touched)
    }

    /// Makes a sub-task of `note` a note of its own, at `place`, its record begun with `status`.
    pub(in crate::notes::domain) fn take_subtask_out(
        &mut self,
        note: &str,
        id: &str,
        status: NoteStatus,
        place: &Place,
        now: u64,
    ) -> anyhow::Result<Vec<Touched>> {
        let at = self.find(note)?.subtask_at(id)?;
        let places = self.places(id, place)?;
        let giver = self.note_mut(note)?;
        let Subtask {
            id, text, images, ..
        } = giver.subtasks.remove(at);
        let gave = giver.touched(now);
        let mut touched = vec![Touched::Note(id.clone()), gave];
        self.notes.push(Note {
            id,
            position: 0.0,
            text,
            edited: now,
            statuses: Statuses::begun(status, now),
            images,
            subtasks: Vec::new(),
        });
        touched.extend(self.put_at(places)?);
        Ok(touched)
    }

    pub(in crate::notes::domain) fn delete_subtask(
        &mut self,
        note: &str,
        id: &str,
        now: u64,
    ) -> anyhow::Result<Vec<Touched>> {
        let note = self.note_mut(note)?;
        let at = note.subtask_at(id)?;
        note.subtasks.remove(at);
        Ok(vec![note.touched(now)])
    }

    /// Puts a sub-task of `note` that was deleted, or made a note, back at `index` with the status
    /// it had (undo): with what was written since where it is by now, which goes; as it was, once
    /// gone.
    pub(in crate::notes::domain) fn restore_subtask(
        &mut self,
        note: &str,
        was: Subtask,
        index: usize,
        now: u64,
    ) -> anyhow::Result<Vec<Touched>> {
        checked_subtask(&was)?;
        self.find(note)?;
        let mut back = was;
        let mut touched = Vec::new();
        if let Some(made) = self.note(&back.id) {
            checked_nest(made, note)?;
            (back.text, back.images) = (made.text.clone(), made.images.clone());
            touched = self.take_out(&back.id);
        } else if let Some((moved, gave)) = self.take_subtask(&back.id, now) {
            (back.text, back.images) = (moved.text, moved.images);
            touched.push(gave);
        }
        let note = self.note_mut(note)?;
        note.subtasks.insert(index.min(note.subtasks.len()), back);
        touched.insert(0, note.touched(now));
        touched.dedup();
        Ok(touched)
    }

    /// Takes the sub-task `id` out of the note it is in, if it is in one.
    pub(super) fn take_subtask(&mut self, id: &str, now: u64) -> Option<(Subtask, Touched)> {
        self.notes.iter_mut().find_map(|note| {
            let at = note.held_at(id)?;
            Some((note.subtasks.remove(at), note.touched(now)))
        })
    }
}

/// Refuses a note as a sub-task of `into`: it goes into another one, and with sub-tasks into none,
/// as a sub-task has none of its own.
fn checked_nest(note: &Note, into: &str) -> Result<(), CannotNest> {
    if note.id == into {
        return Err(CannotNest::IntoItself(into.into()));
    }
    if !note.subtasks.is_empty() {
        return Err(CannotNest::HasSubtasks(note.id.clone()));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::super::tests::*;
    use super::super::MAX_NOTE_BYTES;
    use super::*;
    use crate::notes::domain::{ImageKind, NoteImage, NotePart};
    use crate::shared::error::user_facing_code;

    /// A book of `card`, with the sub-tasks "one", "two" and "three" (ids 11 to 13), over `other`,
    /// with "theirs" (21); and their ids.
    fn split() -> (NoteBook, String, String) {
        let mut book = with_notes(&["card", "other"]);
        let [card, other] = ["card", "other"].map(|text| id_of(&book, text));
        for (note, n, text) in [
            (&card, 11, "one"),
            (&card, 12, "two"),
            (&card, 13, "three"),
            (&other, 21, "theirs"),
        ] {
            book.add_subtask(note, subtask(n, text), 1).unwrap();
        }
        (book, card, other)
    }

    fn parts(book: &NoteBook, note: &str) -> Vec<String> {
        let note = book.find(note).unwrap();
        note.subtasks.iter().map(|s| s.text.clone()).collect()
    }

    fn touched(ids: &[&str]) -> Vec<Touched> {
        ids.iter().map(|id| Touched::Note((*id).into())).collect()
    }

    fn edited(book: &NoteBook, note: &str) -> u64 {
        book.find(note).unwrap().edited
    }

    fn image(n: u32) -> NoteImage {
        NoteImage {
            id: id(n),
            kind: ImageKind::Png,
            width: 1,
            height: 1,
            bytes: 1,
            marked: None,
        }
    }

    #[test]
    fn a_sub_task_goes_below_the_others_up_to_as_many_as_a_note_takes() {
        let (mut book, card, other) = split();
        assert_eq!(parts(&book, &card), ["one", "two", "three"]);
        let done = book.add_subtask(&card, subtask(14, "four"), 7).unwrap();
        assert_eq!(done, touched(&[&card]));
        assert_eq!(edited(&book, &card), 7);

        for n in 0..(MAX_SUBTASKS as u32 - 4) {
            book.add_subtask(&card, subtask(100 + n, "more"), 7)
                .unwrap();
        }
        let single = book.add(id(9), "single".into(), NoteStatus::Todo, Vec::new(), 1);
        let single = single.unwrap().0.id;
        let before = book.clone();
        let refused = [
            book.add_subtask(&card, subtask(15, "over"), 8),
            book.place_subtask(&other, &id(21), &card, None, 8),
            book.nest(&single, &card, 8),
        ];
        for result in refused {
            assert_eq!(
                user_facing_code(&result.unwrap_err()),
                Some(UserFacingErrorCode::TooManySubtasks)
            );
        }
        assert_eq!(book, before);
        // in its own note there is no one more
        book.place_subtask(&card, &id(13), &card, None, 8).unwrap();
        assert_eq!(parts(&book, &card)[0], "three");
    }

    #[test]
    fn a_status_changes_the_note_once() {
        let (mut book, card, _) = split();
        let done = book.set_subtask_status(&card, &id(12), SubtaskStatus::Done, 7);
        assert_eq!(done.unwrap(), touched(&[&card]));
        let note = book.find(&card).unwrap();
        assert_eq!(note.subtasks[1].status, SubtaskStatus::Done);
        assert_eq!((note.edited, note.status()), (7, NoteStatus::Todo));
        let again = book.set_subtask_status(&card, &id(12), SubtaskStatus::Done, 9);
        assert_eq!((again.unwrap(), edited(&book, &card)), (Vec::new(), 7));
    }

    #[test]
    fn a_sub_task_goes_after_another_or_on_top_in_its_note() {
        let (mut book, card, _) = split();
        let mut place = |n: u32, after: Option<u32>| {
            let after = after.map(id);
            let done = book.place_subtask(&card, &id(n), &card, after.as_deref(), 7);
            (done.unwrap(), parts(&book, &card))
        };
        assert_eq!(
            place(11, Some(12)),
            (
                touched(&[&card]),
                vec!["two".into(), "one".into(), "three".into()]
            )
        );
        assert_eq!(place(13, None).1, ["three", "two", "one"]);
        assert_eq!(place(12, Some(11)).1, ["three", "one", "two"]);
        // where it is already
        assert_eq!(place(11, Some(13)).0, []);
        assert_eq!(place(13, None).0, []);
    }

    #[test]
    fn a_sub_task_goes_to_another_note_as_it_is_the_one_that_receives_first() {
        let (mut book, card, other) = split();
        book.set_subtask_status(&card, &id(12), SubtaskStatus::InProgress, 2)
            .unwrap();
        let done = book.place_subtask(&card, &id(12), &other, Some(&id(21)), 7);
        assert_eq!(done.unwrap(), touched(&[&other, &card]));
        assert_eq!(parts(&book, &card), ["one", "three"]);
        assert_eq!(parts(&book, &other), ["theirs", "two"]);
        let there = &book.find(&other).unwrap().subtasks[1];
        assert_eq!(there.status, SubtaskStatus::InProgress);
        assert_eq!((edited(&book, &card), edited(&book, &other)), (7, 7));
    }

    #[test]
    fn a_note_made_a_sub_task_keeps_what_it_says_and_whether_it_began() {
        use NoteStatus::*;
        for (status, kept) in [
            (Todo, SubtaskStatus::Todo),
            (InProgress, SubtaskStatus::InProgress),
            (Question, SubtaskStatus::Todo),
            (ToConfirm, SubtaskStatus::Todo),
            (Done, SubtaskStatus::Done),
        ] {
            let (mut book, card, _) = split();
            book.add(id(9), "single".into(), status, Vec::new(), 1)
                .unwrap();
            let own = NotePart::own(&id(9));
            book.add_images(&own, vec![image(31)], 1).unwrap();
            let done = book.nest(&id(9), &card, 7).unwrap();
            assert_eq!(done, touched(&[&card, &id(9)]));
            assert!(book.note(&id(9)).is_none());
            let note = book.find(&card).unwrap();
            let expected = Subtask {
                status: kept,
                images: vec![image(31)],
                ..subtask(9, "single")
            };
            assert_eq!(note.subtasks[3..], [expected]);
            assert_eq!(note.edited, 7);
        }
    }

    #[test]
    fn a_note_with_sub_tasks_goes_into_no_other_nor_any_into_itself() {
        let (mut book, card, other) = split();
        let single = id(9);
        book.add(
            single.clone(),
            "single".into(),
            NoteStatus::Todo,
            Vec::new(),
            1,
        )
        .unwrap();
        let before = book.clone();
        for (note, into, refused) in [
            (&card, &other, CannotNest::HasSubtasks(card.clone())),
            (&single, &single, CannotNest::IntoItself(single.clone())),
            (&card, &card, CannotNest::IntoItself(card.clone())),
        ] {
            let error = book.nest(note, into, 7).unwrap_err();
            assert_eq!(error.downcast_ref(), Some(&refused));
        }
        assert!(book.nest(&single, "gone", 7).is_err());
        assert_eq!(book, before);
    }

    #[test]
    fn a_sub_task_taken_out_is_a_note_from_then_on_where_it_is_put() {
        let (mut book, card, other) = split();
        let inside = NotePart {
            note: card.clone(),
            subtask: Some(id(12)),
        };
        book.add_images(&inside, vec![image(31)], 1).unwrap();
        let below = Place::After(card.clone());
        let done = book.take_subtask_out(&card, &id(12), NoteStatus::ToConfirm, &below, 7);
        assert_eq!(done.unwrap()[..2], touched(&[&id(12), &card]));
        assert_eq!(order(&book), ["card", "two", "other"]);
        assert_eq!(parts(&book, &card), ["one", "three"]);
        let note = book.find(&id(12)).unwrap();
        assert_eq!(note.statuses, Statuses::begun(NoteStatus::ToConfirm, 7));
        assert_eq!((note.edited, edited(&book, &card)), (7, 7));
        assert_eq!(note.images, [image(31)]);

        book.take_subtask_out(&card, &id(13), NoteStatus::Todo, &Place::Top, 8)
            .unwrap();
        assert_eq!(order(&book), ["three", "card", "two", "other"]);

        // no room between two notes: the book is numbered again
        for (id, position) in [(&card, 0.0), (&id(12), 1e-12), (&other, 1.0)] {
            book.note_mut(id).unwrap().position = position;
        }
        let done = book.take_subtask_out(&card, &id(11), NoteStatus::Todo, &below, 9);
        assert_eq!(done.unwrap()[..2], touched(&[&id(11), &card]));
        assert_eq!(order(&book), ["three", "card", "one", "two", "other"]);

        let before = book.clone();
        let nowhere = Place::After("gone".into());
        let done = book.take_subtask_out(&other, &id(21), NoteStatus::Todo, &nowhere, 9);
        assert!(done.is_err());
        assert_eq!(book, before);
    }

    #[test]
    fn an_undo_puts_a_sub_task_back_in_its_place_with_what_was_written_since() {
        let (mut book, card, _) = split();
        book.set_subtask_status(&card, &id(12), SubtaskStatus::InProgress, 2)
            .unwrap();
        let was = book.find(&card).unwrap().subtasks[1].clone();
        let below = Place::After(card.clone());
        book.take_subtask_out(&card, &id(12), NoteStatus::Done, &below, 7)
            .unwrap();
        let own = NotePart::own(&id(12));
        book.set_text(&own, "two, then more".into(), 8).unwrap();
        book.add_images(&own, vec![image(31)], 8).unwrap();
        let done = book.restore_subtask(&card, was.clone(), 1, 9).unwrap();
        assert_eq!(done, touched(&[&card, &id(12)]));
        assert!(book.note(&id(12)).is_none());
        let expected = Subtask {
            text: "two, then more".into(),
            images: vec![image(31)],
            ..was.clone()
        };
        assert_eq!(book.find(&card).unwrap().subtasks[1], expected);

        // deleted, it comes back as it was, at the end when fewer are left
        book.delete_subtask(&card, &id(12), 10).unwrap();
        book.delete_subtask(&card, &id(13), 10).unwrap();
        book.restore_subtask(&card, was.clone(), 2, 11).unwrap();
        assert_eq!(book.find(&card).unwrap().subtasks[1], was);
        assert_eq!(edited(&book, &card), 11);
    }

    #[test]
    fn an_undo_takes_a_sub_task_back_from_the_note_it_is_in_by_now() {
        let (mut book, card, other) = split();
        let was = book.find(&card).unwrap().subtasks[1].clone();
        book.take_subtask_out(&card, &id(12), NoteStatus::Todo, &Place::Top, 7)
            .unwrap();
        book.nest(&id(12), &other, 8).unwrap();
        let done = book.restore_subtask(&card, was.clone(), 1, 9).unwrap();
        assert_eq!(done, touched(&[&card, &other]));
        assert_eq!(parts(&book, &card), ["one", "two", "three"]);
        assert_eq!(parts(&book, &other), ["theirs"]);
        // there already, it is there once
        let again = book.restore_subtask(&card, was, 0, 10).unwrap();
        assert_eq!(again, touched(&[&card]));
        assert_eq!(parts(&book, &card), ["two", "one", "three"]);
    }

    #[test]
    fn an_undo_that_would_lose_sub_tasks_or_put_a_foreign_file_in_is_refused() {
        let (mut book, card, _) = split();
        let was = book.find(&card).unwrap().subtasks[1].clone();
        book.take_subtask_out(&card, &id(12), NoteStatus::Todo, &Place::Top, 7)
            .unwrap();
        assert!(book.restore_subtask(&id(12), was.clone(), 0, 8).is_err());
        book.add_subtask(&id(12), subtask(41, "its own"), 8)
            .unwrap();
        let split_again = book.clone();
        assert!(book.restore_subtask(&card, was.clone(), 1, 9).is_err());
        assert!(book.restore_subtask("gone", was.clone(), 1, 9).is_err());
        let foreign = Subtask {
            id: "../../escape".into(),
            ..was
        };
        assert!(book.restore_subtask(&card, foreign, 1, 9).is_err());
        assert_eq!(book, split_again);
    }

    #[test]
    fn an_undo_makes_a_sub_task_the_note_it_was_with_what_was_written_since() {
        let (mut book, card, other) = split();
        let (was, _) = book
            .add(id(9), "single".into(), NoteStatus::Question, Vec::new(), 1)
            .unwrap();
        book.nest(&id(9), &card, 7).unwrap();
        // in another note since, and written in
        book.place_subtask(&card, &id(9), &other, None, 8).unwrap();
        let inside = NotePart {
            note: other.clone(),
            subtask: Some(id(9)),
        };
        book.set_text(&inside, "single, then more".into(), 8)
            .unwrap();
        let done = book.restore(was.clone(), 9).unwrap();
        assert_eq!(done, touched(&[&id(9), &other]));
        let expected = Note {
            text: "single, then more".into(),
            ..was.clone()
        };
        assert_eq!(book.find(&id(9)).unwrap(), &expected);
        assert_eq!(parts(&book, &other), ["theirs"]);

        // deleted as a sub-task meanwhile: as it was
        book.nest(&id(9), &card, 10).unwrap();
        book.delete_subtask(&card, &id(9), 11).unwrap();
        book.restore(was.clone(), 12).unwrap();
        assert_eq!(book.find(&id(9)).unwrap(), &was);
    }

    #[test]
    fn a_sub_task_that_is_not_there_is_a_note_missing_and_one_too_long_is_refused() {
        let (mut book, card, other) = split();
        let before = book.clone();
        let theirs = id(21);
        let missing = [
            book.set_subtask_status(&card, &theirs, SubtaskStatus::Done, 7),
            book.place_subtask(&card, &theirs, &card, None, 7),
            book.place_subtask(&card, &id(11), &card, Some(&theirs), 7),
            book.place_subtask(&card, &id(11), "gone", None, 7),
            book.delete_subtask(&card, &theirs, 7),
            book.take_subtask_out(&card, &theirs, NoteStatus::Todo, &Place::Top, 7),
        ];
        for result in missing {
            assert_eq!(
                user_facing_code(&result.unwrap_err()),
                Some(UserFacingErrorCode::NoteMissing)
            );
        }
        let long = subtask(14, &"x".repeat(MAX_NOTE_BYTES + 1));
        assert_eq!(
            user_facing_code(&book.add_subtask(&other, long, 7).unwrap_err()),
            Some(UserFacingErrorCode::NoteTooLong)
        );
        assert_eq!(book, before);
    }
}
