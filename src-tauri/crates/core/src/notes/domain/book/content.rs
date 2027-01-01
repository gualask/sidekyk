//! A book's changes to text and images, of a note and of its sub-tasks alike: one of a sub-task is
//! a change of its note. A change that changes nothing touches nothing.

use super::super::contracts::{Note, NoteImage, NotePart};
use super::{checked_image, checked_text, NoteBook, Touched};

impl NoteBook {
    pub(in crate::notes::domain) fn set_text(
        &mut self,
        part: &NotePart,
        text: String,
        now: u64,
    ) -> anyhow::Result<(Note, Vec<Touched>)> {
        checked_text(&text)?;
        self.change_content(part, now, |own, _| {
            if *own == text {
                return Ok(false);
            }
            *own = text;
            Ok(true)
        })
    }

    /// Images added below those there, in the order given.
    pub(in crate::notes::domain) fn add_images(
        &mut self,
        part: &NotePart,
        images: Vec<NoteImage>,
        now: u64,
    ) -> anyhow::Result<(Note, Vec<Touched>)> {
        self.change_content(part, now, |_, own| {
            let added = !images.is_empty();
            own.extend(images);
            Ok(added)
        })
    }

    /// Takes an image out; its files stay until the book is next read, so an undo
    /// (`restore_image`) finds them.
    pub(in crate::notes::domain) fn remove_image(
        &mut self,
        part: &NotePart,
        image: &str,
        now: u64,
    ) -> anyhow::Result<(Note, Vec<Touched>)> {
        self.change_content(part, now, |_, own| {
            let before = own.len();
            own.retain(|i| i.id != image);
            Ok(own.len() < before)
        })
    }

    /// Puts an image taken out back at `index` among those there by then (undo).
    pub(in crate::notes::domain) fn restore_image(
        &mut self,
        part: &NotePart,
        image: NoteImage,
        index: usize,
        now: u64,
    ) -> anyhow::Result<(Note, Vec<Touched>)> {
        checked_image(&image)?;
        self.change_content(part, now, |_, own| {
            if own.iter().any(|i| i.id == image.id) {
                return Ok(false);
            }
            own.insert(index.min(own.len()), image);
            Ok(true)
        })
    }

    /// Puts `image` in the place of the one `replaced` names: the same image marked anew, or given
    /// back unmarked. The files of the one it replaces stay until the book is next read.
    pub(in crate::notes::domain) fn replace_image(
        &mut self,
        part: &NotePart,
        replaced: &str,
        image: NoteImage,
        now: u64,
    ) -> anyhow::Result<(Note, Vec<Touched>)> {
        self.change_content(part, now, |_, own| {
            let place = own.iter_mut().find(|i| i.id == replaced);
            let place = place.ok_or_else(|| no_image(replaced))?;
            if *place == image {
                return Ok(false);
            }
            *place = image;
            Ok(true)
        })
    }

    /// The image `image` of a part.
    pub(in crate::notes::domain) fn image_of(
        &self,
        part: &NotePart,
        image: &str,
    ) -> anyhow::Result<&NoteImage> {
        let note = self.find(&part.note)?;
        let images = match &part.subtask {
            None => &note.images,
            Some(id) => &note.subtasks[note.subtask_at(id)?].images,
        };
        let found = images.iter().find(|i| i.id == image);
        found.ok_or_else(|| no_image(image))
    }

    /// Runs `change` on the text and the images of a part; it tells whether it changed them, which
    /// changes the note at `now`.
    fn change_content(
        &mut self,
        part: &NotePart,
        now: u64,
        change: impl FnOnce(&mut String, &mut Vec<NoteImage>) -> anyhow::Result<bool>,
    ) -> anyhow::Result<(Note, Vec<Touched>)> {
        let note = self.note_mut(&part.note)?;
        let changed = match &part.subtask {
            None => change(&mut note.text, &mut note.images)?,
            Some(id) => {
                let at = note.subtask_at(id)?;
                let subtask = &mut note.subtasks[at];
                change(&mut subtask.text, &mut subtask.images)?
            }
        };
        if !changed {
            return Ok((note.clone(), Vec::new()));
        }
        note.edited = now;
        Ok((note.clone(), vec![Touched::Note(part.note.clone())]))
    }
}

fn no_image(id: &str) -> anyhow::Error {
    anyhow::anyhow!("no image {id} there")
}

#[cfg(test)]
mod tests {
    use super::super::tests::*;
    use super::super::MAX_NOTE_BYTES;
    use super::*;
    use crate::notes::domain::{ImageKind, NoteStatus};
    use crate::shared::error::{user_facing_code, UserFacingErrorCode};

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

    /// A book of one note with one sub-task, and the two parts that have a text.
    fn a_note_in_two_parts() -> (NoteBook, [NotePart; 2]) {
        let mut book = with_notes(&["a"]);
        book.notes[0].subtasks = vec![subtask(2, "part")];
        let own = NotePart::own(&book.notes[0].id);
        let inside = NotePart {
            subtask: Some(id(2)),
            ..own.clone()
        };
        (book, [own, inside])
    }

    /// The text and the images' ids of a part.
    fn content(note: &Note, part: &NotePart) -> (String, Vec<String>) {
        let (text, images) = match &part.subtask {
            None => (&note.text, &note.images),
            Some(id) => {
                let subtask = note.subtasks.iter().find(|s| &s.id == id).unwrap();
                (&subtask.text, &subtask.images)
            }
        };
        (text.clone(), images.iter().map(|i| i.id.clone()).collect())
    }

    #[test]
    fn a_text_changes_its_part_alone_and_the_note_s_time() {
        for at in [0, 1] {
            let (mut book, parts) = a_note_in_two_parts();
            let before = book.notes[0].clone();
            let (note, touched) = book.set_text(&parts[at], "new".into(), 5).unwrap();
            assert_eq!(content(&note, &parts[at]).0, "new");
            let other = &parts[1 - at];
            assert_eq!(content(&note, other), content(&before, other));
            assert_eq!((before.edited, note.edited), (1, 5));
            assert_eq!(touched, [Touched::Note(note.id.clone())]);
            // the same text again keeps the time, and writes nothing
            let (note, touched) = book.set_text(&parts[at], "new".into(), 9).unwrap();
            assert_eq!((note.edited, touched), (5, Vec::new()));
        }
    }

    #[test]
    fn a_text_too_long_is_refused() {
        let (mut book, parts) = a_note_in_two_parts();
        let before = book.clone();
        let long = "x".repeat(MAX_NOTE_BYTES + 1);
        let refused = [
            book.add(id(9), long.clone(), NoteStatus::Todo, Vec::new(), 1)
                .unwrap_err(),
            book.set_text(&parts[0], long.clone(), 1).unwrap_err(),
            book.set_text(&parts[1], long, 1).unwrap_err(),
        ];
        for error in refused {
            assert_eq!(
                user_facing_code(&error),
                Some(UserFacingErrorCode::NoteTooLong)
            );
        }
        assert_eq!(book, before);
    }

    #[test]
    fn an_image_taken_out_goes_back_where_it_was_among_those_there_by_then() {
        for at in [0, 1] {
            let (mut book, parts) = a_note_in_two_parts();
            let part = &parts[at];
            let ids = |note: &Note| content(note, part).1;
            book.add_images(part, vec![image(11), image(12), image(13)], 5)
                .unwrap();
            let (note, _) = book.remove_image(part, &id(12), 6).unwrap();
            assert_eq!(ids(&note), [id(11), id(13)]);
            // what came since stays
            book.set_text(part, "since".into(), 7).unwrap();
            book.add_images(part, vec![image(14)], 7).unwrap();
            let (note, touched) = book.restore_image(part, image(12), 1, 8).unwrap();
            assert_eq!(ids(&note), [id(11), id(12), id(13), id(14)]);
            assert_eq!((content(&note, part).0.as_str(), note.edited), ("since", 8));
            assert_eq!(touched, [Touched::Note(note.id.clone())]);
            // back already
            assert!(book
                .restore_image(part, image(12), 0, 9)
                .unwrap()
                .1
                .is_empty());

            for id in [id(11), id(13), id(14)] {
                book.remove_image(part, &id, 9).unwrap();
            }
            let (note, _) = book.restore_image(part, image(14), 3, 9).unwrap();
            assert_eq!(ids(&note), [id(12), id(14)]);
        }
    }

    #[test]
    fn an_image_with_a_foreign_id_does_not_go_back() {
        let (mut book, [own, _]) = a_note_in_two_parts();
        let foreign = NoteImage {
            id: "../../escape".into(),
            ..image(1)
        };
        assert!(book.restore_image(&own, foreign, 0, 5).is_err());
        assert!(book.notes[0].images.is_empty());
    }

    #[test]
    fn an_image_takes_the_place_of_another_in_its_part() {
        let (mut book, [own, inside]) = a_note_in_two_parts();
        book.add_images(&inside, vec![image(11), image(12)], 5)
            .unwrap();
        assert!(book.replace_image(&own, &id(11), image(13), 6).is_err());
        assert!(book.image_of(&own, &id(11)).is_err());
        let (note, _) = book.replace_image(&inside, &id(11), image(13), 6).unwrap();
        assert_eq!(content(&note, &inside).1, [id(13), id(12)]);
        assert_eq!(book.image_of(&inside, &id(13)).unwrap(), &image(13));
    }

    #[test]
    fn a_part_that_is_not_there_is_a_note_missing() {
        let (mut book, [own, _]) = a_note_in_two_parts();
        let gone = NotePart {
            subtask: Some(id(7)),
            ..own
        };
        for part in [NotePart::own("gone"), gone] {
            let error = book.set_text(&part, "x".into(), 1).unwrap_err();
            assert_eq!(
                user_facing_code(&error),
                Some(UserFacingErrorCode::NoteMissing)
            );
        }
    }
}
