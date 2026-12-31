//! The changes of a call on a copy of the book, each one the book's own.
use super::super::{now, Note, Touched};
use super::checks::checked_title;
use crate::notes::domain::agents::{Edit, Failure, NewTodo};
use crate::notes::domain::book::NoteBook;
use crate::notes::domain::store::lists::new_list_id;
use crate::notes::domain::store::notes::new_note_id;
use crate::notes::domain::text::{only_passage, text_parts, with_paragraph};
use crate::notes::domain::Place;

/// A copy of the book as the changes leave it, and what they touched.
pub(super) struct Draft {
    pub(super) notes: NoteBook,
    pub(super) touched: Vec<Touched>,
}

impl Draft {
    pub(super) fn of(notes: &NoteBook) -> Self {
        Self {
            notes: notes.clone(),
            touched: Vec::new(),
        }
    }

    /// Makes one of the book's own changes.
    pub(super) fn make<T>(
        &mut self,
        change: impl FnOnce(&mut NoteBook) -> anyhow::Result<(T, Vec<Touched>)>,
    ) -> anyhow::Result<T> {
        let (value, touched) = change(&mut self.notes)?;
        self.touched.extend(touched);
        Ok(value)
    }

    /// The id of the list a call names, made when its name is of none.
    pub(super) fn list(&mut self, list: ListRef) -> anyhow::Result<String> {
        match list {
            ListRef::Id(id) if self.notes.list_index(&id).is_err() => {
                Err(Failure::Missing(id).into())
            }
            ListRef::Id(id) => Ok(id),
            ListRef::Name(name) => self.make(|notes| {
                let (id, _, touched) = notes.list_named(&name, new_list_id(notes))?;
                Ok((id, touched))
            }),
        }
    }

    pub(super) fn add(&mut self, card: NewTodo, list: &str) -> anyhow::Result<String> {
        let id = new_note_id(&self.notes);
        let text = with_paragraph(card.title.trim(), &card.description.unwrap_or_default());
        let now = now();
        self.make(|notes| notes.add(id.clone(), list, text, now))?;
        self.make(|notes| notes.set_status(&id, card.status, now))?;
        Ok(id)
    }

    pub(super) fn edit(&mut self, id: &str, edit: &Edit) -> anyhow::Result<()> {
        let text = edited(self.notes.find(id)?, edit)?;
        self.make(|notes| notes.set_text(id, text, now()))?;
        Ok(())
    }

    /// Moves cards to the place asked for, in `list` or in the one they share. Without a place
    /// only those that change list move, to its bottom.
    pub(super) fn move_cards(
        &mut self,
        ids: &[String],
        list: Option<&str>,
        place: Option<Place>,
    ) -> anyhow::Result<()> {
        match (list, place) {
            (None, None) => Ok(()),
            (Some(list), Some(place)) => self.put(ids, list, place),
            (None, Some(place)) => {
                let list = self.shared_list(ids)?;
                self.put(ids, &list, place)
            }
            (Some(list), None) => {
                let elsewhere = |id: &&String| self.notes.note(id).is_some_and(|n| n.list != list);
                let entering: Vec<String> = ids.iter().filter(elsewhere).cloned().collect();
                self.put(&entering, list, Place::Bottom)
            }
        }
    }

    fn shared_list(&self, ids: &[String]) -> Result<String, Failure> {
        let mut lists: Vec<&str> = ids
            .iter()
            .filter_map(|id| self.notes.note(id))
            .map(|note| note.list.as_str())
            .collect();
        lists.dedup();
        match lists[..] {
            [list] => Ok(list.into()),
            _ => Err(Failure::invalid(
                "the cards are in different lists, give the one place is for",
            )),
        }
    }

    /// Puts cards in a list in a row, in their order.
    pub(super) fn put(
        &mut self,
        ids: &[String],
        list: &str,
        mut place: Place,
    ) -> anyhow::Result<()> {
        if let Place::After(other) = &place {
            let there = |note: &Note| note.list == list && note.is_open();
            if ids.contains(other) || !self.notes.note(other).is_some_and(there) {
                return Err(Failure::invalid(
                    "place must be top, bottom, or the ID of another card of that list, not done",
                )
                .into());
            }
        }
        for id in ids {
            self.make(|notes| notes.place(id, list, &place))?;
            place = Place::After(id.clone());
        }
        Ok(())
    }
}

/// A list as a call names it.
pub(super) enum ListRef {
    Id(String),
    Name(String),
}

impl ListRef {
    pub(super) fn given(id: Option<String>, name: Option<String>) -> Result<Option<Self>, Failure> {
        match (id, name) {
            (Some(_), Some(_)) => Err(Failure::invalid("give listId or listName, not both")),
            (None, Some(name)) if name.trim().is_empty() => {
                Err(Failure::invalid("listName is blank"))
            }
            (Some(id), None) => Ok(Some(Self::Id(id))),
            (None, Some(name)) => Ok(Some(Self::Name(name))),
            (None, None) => Ok(None),
        }
    }
}

/// A card's text after an edit; its title is still one line.
fn edited(note: &Note, edit: &Edit) -> Result<String, Failure> {
    let text = &note.text;
    let Some(old) = &edit.old else {
        return Ok(with_paragraph(text, &edit.new));
    };
    let at = only_passage(text, old).ok_or_else(|| Failure::Passage(note.id.clone()))?;
    let (title, _) = text_parts(text);
    if at.start < title.end {
        let title = [
            &text[title.start..at.start],
            &edit.new,
            &text[at.end..title.end],
        ];
        checked_title(&title.concat())?;
    }
    let edited = [&text[..at.start], &edit.new, &text[at.end..]].concat();
    Ok(edited.trim_end().into())
}
