//! A book's changes to its notes: written, edited, given a status, moved, restored, deleted, and
//! taken in from another book or given to it.

use super::super::contracts::{ListTarget, Note, NoteImage, NoteStatus, Place};
use super::{above, below, checked_note, checked_text, missing, NoteBook, Touched};

/// Below this gap between two positions, a note moved between them renumbers its list instead.
const MIN_GAP: f64 = 1e-9;

impl NoteBook {
    /// A note written in a list, on top of it.
    pub(in crate::notes::domain) fn add(
        &mut self,
        id: String,
        list: &str,
        text: String,
        now: u64,
    ) -> anyhow::Result<(Note, Vec<Touched>)> {
        checked_text(&text)?;
        self.list_index(list)?;
        let position = self.top_position(list, "");
        let note = Note {
            id,
            list: list.into(),
            position,
            text,
            edited: now,
            status: NoteStatus::Todo,
            since: now,
            images: Vec::new(),
        };
        self.notes.push(note.clone());
        let touched = vec![Touched::Note(note.id.clone())];
        Ok((note, touched))
    }

    pub(in crate::notes::domain) fn set_text(
        &mut self,
        id: &str,
        text: String,
        now: u64,
    ) -> anyhow::Result<(Note, Vec<Touched>)> {
        checked_text(&text)?;
        let note = self.note_mut(id)?;
        if note.text == text {
            return Ok((note.clone(), Vec::new()));
        }
        note.text = text;
        note.edited = now;
        Ok((note.clone(), vec![Touched::Note(id.into())]))
    }

    /// Images added below a note's, in the order given.
    pub(in crate::notes::domain) fn add_images(
        &mut self,
        id: &str,
        images: Vec<NoteImage>,
        now: u64,
    ) -> anyhow::Result<(Note, Vec<Touched>)> {
        let note = self.note_mut(id)?;
        if images.is_empty() {
            return Ok((note.clone(), Vec::new()));
        }
        note.images.extend(images);
        note.edited = now;
        Ok((note.clone(), vec![Touched::Note(id.into())]))
    }

    /// Takes an image out of a note; its files stay until the book is next read, so an undo
    /// (`restore`) finds them.
    pub(in crate::notes::domain) fn remove_image(
        &mut self,
        id: &str,
        image: &str,
        now: u64,
    ) -> anyhow::Result<(Note, Vec<Touched>)> {
        let note = self.note_mut(id)?;
        let before = note.images.len();
        note.images.retain(|i| i.id != image);
        if note.images.len() == before {
            return Ok((note.clone(), Vec::new()));
        }
        note.edited = now;
        Ok((note.clone(), vec![Touched::Note(id.into())]))
    }

    /// Puts `image` in the place of the note's image `id` was: the same image marked anew, or
    /// given back unmarked. The files of the one it replaces stay until the book is next read.
    pub(in crate::notes::domain) fn replace_image(
        &mut self,
        id: &str,
        replaced: &str,
        image: NoteImage,
        now: u64,
    ) -> anyhow::Result<(Note, Vec<Touched>)> {
        let note = self.note_mut(id)?;
        let place = note
            .images
            .iter_mut()
            .find(|i| i.id == replaced)
            .ok_or_else(|| anyhow::anyhow!("no image {replaced} in note {id}"))?;
        if *place == image {
            return Ok((note.clone(), Vec::new()));
        }
        *place = image;
        note.edited = now;
        Ok((note.clone(), vec![Touched::Note(id.into())]))
    }

    /// Gives a note a status begun at `since`, in the place it has (`Note::set_status`).
    pub(in crate::notes::domain) fn set_status(
        &mut self,
        id: &str,
        status: NoteStatus,
        since: u64,
    ) -> anyhow::Result<(Note, Vec<Touched>)> {
        let note = self.note_mut(id)?;
        if !note.set_status(status, since) {
            return Ok((note.clone(), Vec::new()));
        }
        Ok((note.clone(), vec![Touched::Note(id.into())]))
    }

    /// Puts a note in `list` (another list, or its own) at `place`. Usually only the note
    /// changes; when there is no room left between its neighbors, the list is renumbered and every
    /// note of it comes back.
    pub(in crate::notes::domain) fn place(
        &mut self,
        id: &str,
        list: &str,
        place: &Place,
    ) -> anyhow::Result<(Vec<Note>, Vec<Touched>)> {
        self.list_index(list)?;
        self.find(id)?;
        let others = self.in_place(list, id);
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
            return self.moved(id, list, position);
        }
        let mut order: Vec<String> = others.iter().map(|n| n.id.clone()).collect();
        order.insert(index, id.into());
        self.renumbered(list, order)
    }

    /// The note of `id` put in `list` at `position`: the only note that changes.
    fn moved(
        &mut self,
        id: &str,
        list: &str,
        position: f64,
    ) -> anyhow::Result<(Vec<Note>, Vec<Touched>)> {
        let note = self.note_mut(id)?;
        let touched = reposition(note, list, position);
        Ok((vec![note.clone()], vec![touched]))
    }

    /// The notes of `order` put in `list`, numbered from 0 in that order.
    fn renumbered(
        &mut self,
        list: &str,
        order: Vec<String>,
    ) -> anyhow::Result<(Vec<Note>, Vec<Touched>)> {
        let mut changed = Vec::with_capacity(order.len());
        let mut touched = Vec::with_capacity(order.len());
        for (place, note_id) in order.iter().enumerate() {
            let note = self.note_mut(note_id)?;
            touched.push(reposition(note, list, place as f64));
            changed.push(note.clone());
        }
        Ok((changed, touched))
    }

    /// `was`, a note moved to this book or within it, as it goes back where it was (undo): as it is
    /// now, what changed since kept, in the list and place it had; as it was, once gone from here.
    /// A book without statuses took its own away: it comes back.
    pub(in crate::notes::domain) fn sent_back(&self, was: Note, has_statuses: bool) -> Note {
        let Some(now) = self.note(&was.id) else {
            return was;
        };
        let kept = if has_statuses { now } else { &was };
        Note {
            position: was.position,
            status: kept.status,
            since: kept.since,
            list: was.list,
            ..now.clone()
        }
    }

    /// Puts a note back as it was given, in place of the one with its id if any (undo).
    pub(in crate::notes::domain) fn restore(
        &mut self,
        note: Note,
    ) -> anyhow::Result<(Note, Vec<Touched>)> {
        checked_note(&note)?;
        self.list_index(&note.list)?;
        let touched = vec![self.replace(note.clone())];
        Ok((note, touched))
    }

    pub(in crate::notes::domain) fn delete(&mut self, id: &str) -> anyhow::Result<Vec<Touched>> {
        let touched = self.take_out(id);
        if touched.is_empty() {
            return Err(missing());
        }
        Ok(touched)
    }

    /// The list a moved note goes to, made when asked for (`new_id` its id).
    fn target_list(
        &mut self,
        target: ListTarget,
        new_id: String,
    ) -> anyhow::Result<(String, Vec<Touched>)> {
        match target {
            ListTarget::Open => Ok((self.open_list.clone(), Vec::new())),
            ListTarget::List { id } => {
                self.list_index(&id)?;
                Ok((id, Vec::new()))
            }
            ListTarget::New { name } => {
                let list = self.push_list(new_id, &name)?;
                Ok((list.id, vec![Touched::Lists]))
            }
        }
    }

    /// Takes in a note moved from another book, or from another list of this one, with its id: on
    /// top of the list `target` names (`new_list` the id of one made for it).
    pub(in crate::notes::domain) fn receive(
        &mut self,
        note: Note,
        target: ListTarget,
        new_list: String,
    ) -> anyhow::Result<(Note, Vec<Touched>)> {
        checked_note(&note)?;
        let (list, mut touched) = self.target_list(target, new_list)?;
        let position = self.top_position(&list, &note.id);
        let note = Note {
            list,
            position,
            ..note
        };
        touched.push(self.replace(note.clone()));
        Ok((note, touched))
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

fn reposition(note: &mut Note, list: &str, position: f64) -> Touched {
    note.position = position;
    if note.list == list {
        Touched::Position(note.id.clone())
    } else {
        note.list = list.into();
        Touched::Note(note.id.clone())
    }
}

/// The position between a note's new neighbors, either absent at an end of the list; none when no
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
    use super::super::MAX_NOTE_BYTES;
    use super::*;
    use crate::shared::error::{user_facing_code, UserFacingErrorCode};

    fn after(id: &str) -> Place {
        Place::After(id.into())
    }

    /// Gives a note a status, at a time of no interest.
    fn give(book: &mut NoteBook, id: &str, status: NoteStatus) {
        book.set_status(id, status, 5).unwrap();
    }

    #[test]
    fn a_new_note_goes_on_top_to_do() {
        let mut book = with_notes(&["b", "c"]);
        let (a, _) = book.add(id(9), GENERAL, "a".into(), 5).unwrap();
        assert_eq!(order(&book, GENERAL), ["a", "b", "c"]);
        assert_eq!((a.status, a.since), (NoteStatus::Todo, 5));
    }

    #[test]
    fn a_new_note_goes_over_the_done_ones_too() {
        let mut book = with_notes(&["a", "b"]);
        let a = id_of(&book, "a");
        give(&mut book, &a, NoteStatus::Done);
        book.add(id(9), GENERAL, "new".into(), 5).unwrap();
        give(&mut book, &a, NoteStatus::Todo);
        assert_eq!(order(&book, GENERAL), ["new", "a", "b"]);
    }

    #[test]
    fn a_note_goes_right_after_another_on_top_or_at_the_bottom_alone() {
        let mut book = with_notes(&["a", "b", "c", "d"]);
        let [a, c, d] = ["a", "c", "d"].map(|text| id_of(&book, text));
        let (changed, touched) = book.place(&d, GENERAL, &after(&a)).unwrap();
        assert_eq!(order(&book, GENERAL), ["a", "d", "b", "c"]);
        assert_eq!(changed.len(), 1);
        assert_eq!(touched, vec![Touched::Position(d)]);

        book.place(&a, GENERAL, &after(&c)).unwrap();
        assert_eq!(order(&book, GENERAL), ["d", "b", "c", "a"]);
        book.place(&a, GENERAL, &Place::Top).unwrap();
        assert_eq!(order(&book, GENERAL), ["a", "d", "b", "c"]);
        book.place(&a, GENERAL, &Place::Bottom).unwrap();
        assert_eq!(order(&book, GENERAL), ["d", "b", "c", "a"]);
    }

    #[test]
    fn a_note_goes_right_after_one_of_another_column_done_ones_included() {
        let mut book = with_notes(&["a", "b", "c", "d"]);
        let [a, b, d] = ["a", "b", "d"].map(|text| id_of(&book, text));
        give(&mut book, &a, NoteStatus::InProgress);
        give(&mut book, &b, NoteStatus::Done);
        // right after `a`, so before the done one too, open again
        book.place(&d, GENERAL, &after(&a)).unwrap();
        give(&mut book, &b, NoteStatus::Todo);
        assert_eq!(order(&book, GENERAL), ["a", "d", "b", "c"]);
    }

    #[test]
    fn a_note_follows_only_another_of_that_list() {
        let mut book = with_notes(&["a", "b"]);
        book.add(id(9), RELEASE, "r".into(), 1).unwrap();
        let a = id_of(&book, "a");
        let before = book.clone();
        for other in [a.as_str(), id(9).as_str(), "gone"] {
            let error = book.place(&a, GENERAL, &after(other)).unwrap_err();
            assert_eq!(
                user_facing_code(&error),
                Some(UserFacingErrorCode::NoteMissing)
            );
        }
        assert_eq!(book, before);
    }

    #[test]
    fn without_room_between_two_notes_the_list_is_renumbered_whole() {
        let mut book = with_notes(&["a", "b", "done", "c"]);
        let [a, b, done, c] = ["a", "b", "done", "c"].map(|text| id_of(&book, text));
        for (id, position) in [(&a, -7.0), (&b, -7.0 + 1e-12), (&done, -6.0), (&c, -5.0)] {
            book.note_mut(id).unwrap().position = position;
        }
        give(&mut book, &done, NoteStatus::Done);
        let (changed, touched) = book.place(&c, GENERAL, &after(&a)).unwrap();
        assert_eq!((changed.len(), touched.len()), (4, 4));
        let places: Vec<(&str, f64)> = book
            .in_place(GENERAL, "")
            .iter()
            .map(|n| (n.text.as_str(), n.position))
            .collect();
        assert_eq!(places, [("a", 0.0), ("c", 1.0), ("b", 2.0), ("done", 3.0)]);
    }

    #[test]
    fn a_note_moved_to_another_list_lands_where_asked() {
        let mut book = with_notes(&["a", "b"]);
        book.add(id(9), RELEASE, "r".into(), 1).unwrap();
        let b = id_of(&book, "b");
        book.place(&b, RELEASE, &after(&id(9))).unwrap();
        assert_eq!(order(&book, GENERAL), ["a"]);
        assert_eq!(order(&book, RELEASE), ["r", "b"]);
        book.place(&b, RELEASE, &Place::Top).unwrap();
        assert_eq!(order(&book, RELEASE), ["b", "r"]);
    }

    #[test]
    fn a_note_keeps_its_place_whatever_its_status() {
        let mut book = with_notes(&["a", "b", "c"]);
        let b = book.note(&id_of(&book, "b")).unwrap().clone();
        for status in [
            NoteStatus::InProgress,
            NoteStatus::Question,
            NoteStatus::ToConfirm,
            NoteStatus::Done,
            NoteStatus::Todo,
        ] {
            let (note, touched) = book.set_status(&b.id, status, 7).unwrap();
            let expected = Note {
                status,
                since: 7,
                ..b.clone()
            };
            assert_eq!(note, expected);
            assert_eq!(touched, vec![Touched::Note(b.id.clone())]);
        }
        assert_eq!(order(&book, GENERAL), ["a", "b", "c"]);
    }

    #[test]
    fn editing_the_same_text_keeps_the_time_it_was_edited() {
        let mut book = with_notes(&["a"]);
        let a = id_of(&book, "a");
        assert_eq!(book.set_text(&a, "a".into(), 5).unwrap().0.edited, 1);
        assert_eq!(book.set_text(&a, "b".into(), 5).unwrap().0.edited, 5);
    }

    #[test]
    fn a_note_too_long_is_refused() {
        let mut book = with_notes(&["a"]);
        let long = "x".repeat(MAX_NOTE_BYTES + 1);
        let error = book.add(id(9), GENERAL, long.clone(), 1).unwrap_err();
        assert_eq!(
            user_facing_code(&error),
            Some(UserFacingErrorCode::NoteTooLong)
        );
        assert!(book.set_text(&id_of(&book, "a"), long, 1).is_err());
    }

    #[test]
    fn a_missing_note_or_list_is_named_as_such() {
        let mut book = book();
        for error in [
            book.set_text("gone", "x".into(), 1).unwrap_err(),
            book.delete("gone").unwrap_err(),
        ] {
            assert_eq!(
                user_facing_code(&error),
                Some(UserFacingErrorCode::NoteMissing)
            );
        }
        let error = book.add(id(1), "gone", "x".into(), 1).unwrap_err();
        assert_eq!(
            user_facing_code(&error),
            Some(UserFacingErrorCode::NoteListMissing)
        );
    }

    #[test]
    fn a_change_that_changes_nothing_writes_nothing() {
        let mut book = with_notes(&["a"]);
        let a = id_of(&book, "a");
        assert!(book.set_text(&a, "a".into(), 5).unwrap().1.is_empty());
        let (note, touched) = book.set_status(&a, NoteStatus::Todo, 5).unwrap();
        assert_eq!((note.since, touched), (1, Vec::new()));
    }

    #[test]
    fn a_deleted_note_comes_back_as_it_was() {
        let mut book = with_notes(&["a", "b"]);
        let a = book.note(&id_of(&book, "a")).unwrap().clone();
        book.delete(&a.id).unwrap();
        assert_eq!(order(&book, GENERAL), ["b"]);
        book.restore(a.clone()).unwrap();
        assert_eq!(order(&book, GENERAL), ["a", "b"]);
        // restoring over itself replaces it
        book.restore(a).unwrap();
        assert_eq!(book.notes.len(), 2);
    }

    #[test]
    fn a_note_restored_with_a_foreign_id_is_refused() {
        let mut book = with_notes(&["a"]);
        let mut a = book.notes[0].clone();
        a.id = "../../escape".into();
        assert!(book.restore(a).is_err());
    }
}
