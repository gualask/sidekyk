//! A book's changes to its lists: added, renamed, deleted, restored, opened, and taken in from
//! another book with their notes.

use super::super::contracts::{DeletedList, Note, NoteList, ProjectNotes};
use super::super::status::by_place;
use super::{below, checked_id, checked_note, NoteBook, Touched};

/// The longest list name, in characters; the page's field stops there too (`NameField.tsx` in
/// `src/modules/notes/interfaces/lists/`).
const MAX_LIST_NAME: usize = 200;

fn checked_name(name: &str) -> anyhow::Result<String> {
    let name: String = name.trim().chars().take(MAX_LIST_NAME).collect();
    anyhow::ensure!(!name.is_empty(), "a list needs a name");
    Ok(name)
}

/// `name` with `suffix` after it, cut to leave it room.
fn suffixed(name: &str, suffix: &str) -> String {
    let room = MAX_LIST_NAME.saturating_sub(suffix.chars().count());
    name.chars().take(room).chain(suffix.chars()).collect()
}

impl NoteBook {
    /// A new list, last, and open.
    pub(in crate::notes::domain) fn add_list(
        &mut self,
        id: String,
        name: &str,
    ) -> anyhow::Result<(NoteList, Vec<Touched>)> {
        let list = self.push_list(id, name)?;
        self.open_list = list.id.clone();
        Ok((list, vec![Touched::Lists, Touched::State]))
    }

    /// A new list, last; the open one stays.
    pub(in crate::notes::domain) fn push_list(
        &mut self,
        id: String,
        name: &str,
    ) -> anyhow::Result<NoteList> {
        let list = NoteList {
            id,
            name: checked_name(name)?,
        };
        self.lists.push(list.clone());
        Ok(list)
    }

    /// Takes a list out; when it was open, the first left opens.
    fn remove_list(&mut self, index: usize) -> (NoteList, Vec<Touched>) {
        let list = self.lists.remove(index);
        let mut touched = vec![Touched::Lists];
        if self.open_list == list.id {
            self.open_list = self.lists[0].id.clone();
            touched.push(Touched::State);
        }
        (list, touched)
    }

    /// Takes in a list of another book with its notes: into the list of the same name, else as a
    /// new one, last, of id `new_id`. The list that took them, and whether it was there.
    pub(in crate::notes::domain) fn absorb(
        &mut self,
        list: &NoteList,
        notes: Vec<Note>,
        new_id: String,
    ) -> anyhow::Result<(String, bool, Vec<Touched>)> {
        let (into, joined, mut touched) = self.list_named(&list.name, new_id)?;
        touched.extend(self.put_below(&into, notes)?);
        Ok((into, joined, touched))
    }

    /// Takes in a list of another book with its notes as a list of its own, last, of id `new_id`,
    /// named after `label` too when its name is taken: no list mixes.
    pub(in crate::notes::domain) fn adopt(
        &mut self,
        list: &NoteList,
        notes: Vec<Note>,
        label: &str,
        new_id: String,
    ) -> anyhow::Result<Vec<Touched>> {
        let name = self.free_name(&list.name, label);
        let into = self.push_list(new_id, &name)?.id;
        let mut touched = vec![Touched::Lists];
        touched.extend(self.put_below(&into, notes)?);
        Ok(touched)
    }

    /// Puts notes of another book in a list, below its own in their order.
    fn put_below(&mut self, list: &str, mut notes: Vec<Note>) -> anyhow::Result<Vec<Touched>> {
        let mut last = self.in_place(list, "").last().map(|n| n.position);
        let mut touched = Vec::with_capacity(notes.len());
        notes.sort_by(by_place);
        for note in notes {
            checked_note(&note)?;
            let position = below(last);
            last = Some(position);
            touched.push(self.replace(Note {
                list: list.into(),
                position,
                ..note
            }));
        }
        Ok(touched)
    }

    /// This book's first list of that name, else a new one, last, of id `new_id`; and whether it
    /// was there.
    pub(in crate::notes::domain) fn list_named(
        &mut self,
        name: &str,
        new_id: String,
    ) -> anyhow::Result<(String, bool, Vec<Touched>)> {
        let name = checked_name(name)?;
        if let Some(own) = self.list_called(&name) {
            return Ok((own.id.clone(), true, Vec::new()));
        }
        let list = self.push_list(new_id, &name)?;
        Ok((list.id, false, vec![Touched::Lists]))
    }

    /// The first list of a name, case aside.
    fn list_called(&self, name: &str) -> Option<&NoteList> {
        let wanted = name.to_lowercase();
        self.lists.iter().find(|l| l.name.to_lowercase() == wanted)
    }

    /// The name a list of another book takes here: its own, with `label` after it when a list has
    /// that name ("Notes (web)"), then a number too ("Notes (web) 2").
    fn free_name(&self, name: &str, label: &str) -> String {
        let mut free = name.to_string();
        let mut number = 1;
        while self.list_called(&free).is_some() {
            free = match number {
                1 => suffixed(name, &format!(" ({label})")),
                _ => suffixed(name, &format!(" ({label}) {number}")),
            };
            number += 1;
        }
        free
    }

    /// Gives back what `absorb` took in (undo): the notes of `ids`, and the list `into` when it
    /// was made for them and holds no other note.
    pub(in crate::notes::domain) fn unabsorb(
        &mut self,
        into: &str,
        joined: bool,
        ids: &[String],
    ) -> Vec<Touched> {
        let mut touched: Vec<Touched> = ids.iter().flat_map(|id| self.take_out(id)).collect();
        let kept = joined || self.lists.len() < 2 || self.notes.iter().any(|n| n.list == into);
        if !kept {
            if let Ok(index) = self.list_index(into) {
                touched.extend(self.remove_list(index).1);
            }
        }
        touched
    }

    pub(in crate::notes::domain) fn rename_list(
        &mut self,
        id: &str,
        name: &str,
    ) -> anyhow::Result<(NoteList, Vec<Touched>)> {
        let name = checked_name(name)?;
        let index = self.list_index(id)?;
        self.lists[index].name = name;
        Ok((self.lists[index].clone(), vec![Touched::Lists]))
    }

    /// Deletes a list and its notes; the last list stays. When it was open, the first list left
    /// opens.
    pub(in crate::notes::domain) fn delete_list(
        &mut self,
        id: &str,
    ) -> anyhow::Result<(DeletedList, Vec<Touched>)> {
        let index = self.list_index(id)?;
        anyhow::ensure!(self.lists.len() > 1, "a project keeps one list at least");
        let (list, mut touched) = self.remove_list(index);
        let (notes, kept) = std::mem::take(&mut self.notes)
            .into_iter()
            .partition(|n: &Note| n.list == list.id);
        self.notes = kept;
        touched.extend(notes.iter().map(|n| Touched::Note(n.id.clone())));
        let deleted = DeletedList {
            list,
            index: index as u32,
            notes,
        };
        Ok((deleted, touched))
    }

    /// Brings back a deleted list with its notes, where it was, and opens it (undo).
    pub(in crate::notes::domain) fn restore_list(
        &mut self,
        deleted: DeletedList,
    ) -> anyhow::Result<(ProjectNotes, Vec<Touched>)> {
        let DeletedList { list, index, notes } = deleted;
        checked_id(&list.id)?;
        let list = NoteList {
            name: checked_name(&list.name)?,
            ..list
        };
        anyhow::ensure!(
            !self.lists.iter().any(|l| l.id == list.id),
            "the list is already there"
        );
        for note in &notes {
            checked_note(note)?;
            anyhow::ensure!(note.list == list.id, "a note of another list");
        }
        let index = (index as usize).min(self.lists.len());
        self.open_list = list.id.clone();
        self.lists.insert(index, list);
        let mut touched = vec![Touched::Lists, Touched::State];
        for note in notes {
            touched.push(self.replace(note));
        }
        Ok((self.snapshot(), touched))
    }

    pub(in crate::notes::domain) fn open(&mut self, id: &str) -> anyhow::Result<Vec<Touched>> {
        self.list_index(id)?;
        if self.open_list == id {
            return Ok(Vec::new());
        }
        self.open_list = id.into();
        Ok(vec![Touched::State])
    }
}

#[cfg(test)]
mod tests {
    use super::super::tests::*;
    use super::*;
    use crate::notes::domain::NoteStatus;

    #[test]
    fn a_deleted_list_takes_its_notes_and_comes_back_with_them() {
        let mut book = with_notes(&["a"]);
        book.add(id(9), RELEASE, "r".into(), 1).unwrap();
        book.open(RELEASE).unwrap();
        let (deleted, touched) = book.delete_list(RELEASE).unwrap();
        assert_eq!(deleted.index, 1);
        assert_eq!(deleted.notes.len(), 1);
        assert_eq!(book.open_list, GENERAL);
        assert!(touched.contains(&Touched::Note(id(9))));
        assert_eq!(book.notes.len(), 1);

        let (restored, _) = book.restore_list(deleted).unwrap();
        assert_eq!(restored.lists[1].id, RELEASE);
        assert_eq!(restored.open_list, RELEASE);
        assert_eq!(order(&book, RELEASE), ["r"]);
    }

    #[test]
    fn a_list_taken_in_goes_below_the_one_of_its_name_its_done_notes_in_their_place() {
        let mut giving = with_notes(&["one", "two", "three"]);
        let two = id_of(&giving, "two");
        giving.set_status(&two, NoteStatus::Done, 5).unwrap();
        let mut taking = book();
        taking.add(id(9), GENERAL, "theirs".into(), 1).unwrap();
        let list = giving.lists[0].clone();
        let (into, joined, _) = taking.absorb(&list, giving.notes, id(8)).unwrap();
        assert!(joined);
        assert_eq!(order(&taking, &into), ["theirs", "one", "three"]);
        taking.set_status(&two, NoteStatus::Todo, 6).unwrap();
        assert_eq!(order(&taking, &into), ["theirs", "one", "two", "three"]);
    }

    #[test]
    fn a_list_adopted_is_never_mixed_with_one_of_its_name() {
        let mut taking = book();
        taking.add(id(9), GENERAL, "theirs".into(), 1).unwrap();
        for n in 1..4 {
            let mut giving = with_notes(&[]);
            giving.add(id(n), GENERAL, format!("{n}"), 1).unwrap();
            let list = giving.lists[0].clone();
            taking
                .adopt(&list, giving.notes, "web", id(10 + n))
                .unwrap();
            assert_eq!(order(&taking, &id(10 + n)), [n.to_string()]);
        }
        let names: Vec<&str> = taking.lists.iter().map(|l| l.name.as_str()).collect();
        let web = ["General (web)", "General (web) 2", "General (web) 3"];
        assert_eq!(names, [&["General", "Release"][..], &web].concat());
        assert_eq!(order(&taking, GENERAL), ["theirs"]);
    }

    #[test]
    fn a_long_name_makes_room_for_what_tells_it_apart() {
        let long = NoteList {
            id: id(1),
            name: "x".repeat(MAX_LIST_NAME),
        };
        let mut taking = book();
        for n in 1..4 {
            taking.adopt(&long, Vec::new(), "web", id(10 + n)).unwrap();
        }
        let names: Vec<&str> = taking.lists[3..].iter().map(|l| l.name.as_str()).collect();
        assert!(names.iter().all(|n| n.chars().count() == MAX_LIST_NAME));
        assert!(names[0].ends_with("x (web)") && names[1].ends_with("x (web) 2"));
        // a label longer than a name leaves two alike, each with its own notes
        let label = "y".repeat(MAX_LIST_NAME + 5);
        for n in 1..3 {
            taking.adopt(&long, Vec::new(), &label, id(20 + n)).unwrap();
        }
        assert_eq!(taking.lists.len(), 7);
    }

    #[test]
    fn the_last_list_stays() {
        let mut book = book();
        book.delete_list(RELEASE).unwrap();
        assert!(book.delete_list(GENERAL).is_err());
    }

    #[test]
    fn a_new_list_goes_last_and_opens() {
        let mut book = book();
        let (list, _) = book.add_list(id(5), "  Architecture  ").unwrap();
        assert_eq!(list.name, "Architecture");
        assert_eq!(book.lists.last(), Some(&list));
        assert_eq!(book.open_list, id(5));
        assert!(book.add_list(id(6), "   ").is_err());
        assert_eq!(book.rename_list(&id(5), "Arch").unwrap().0.name, "Arch");
    }

    #[test]
    fn a_list_is_found_by_its_name_or_made_last_without_opening_it() {
        let mut book = book();
        let named = |book: &mut NoteBook, name: &str| book.list_named(name, id(5)).unwrap();
        assert_eq!(
            named(&mut book, " release "),
            (RELEASE.into(), true, Vec::new())
        );
        let made = named(&mut book, " Architecture ");
        assert_eq!(made, (id(5), false, vec![Touched::Lists]));
        assert_eq!(book.lists.last().unwrap().name, "Architecture");
        assert_eq!(book.open_list, GENERAL);
        // a name cut to fit is found again whole
        let long = "x".repeat(MAX_LIST_NAME + 5);
        book.list_named(&long, id(6)).unwrap();
        assert!(book.list_named(&long, id(7)).unwrap().1);
    }

    #[test]
    fn opening_the_open_list_touches_nothing() {
        let mut book = book();
        assert!(book.open(GENERAL).unwrap().is_empty());
        assert_eq!(book.open(RELEASE).unwrap(), vec![Touched::State]);
    }
}
