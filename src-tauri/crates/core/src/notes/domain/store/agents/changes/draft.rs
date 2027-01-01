//! The changes of a call on a copy of the book, each one the book's own.
use super::super::{now, Note, Touched};
use super::checks::{checked_title, subtask_status};
use crate::notes::domain::agents::{
    AddedSubtask, Edit, Failure, NewTodo, SubtaskChange, TodoChange,
};
use crate::notes::domain::book::NoteBook;
use crate::notes::domain::store::notes::new_note_id;
use crate::notes::domain::store::subtasks::new_subtask;
use crate::notes::domain::text::{only_passage, text_parts, with_paragraph};
use crate::notes::domain::{NewSubtask, NotePart, NoteStatus, Place, Subtask};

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
    fn make(
        &mut self,
        change: impl FnOnce(&mut NoteBook) -> anyhow::Result<Vec<Touched>>,
    ) -> anyhow::Result<()> {
        let touched = change(&mut self.notes)?;
        self.touched.extend(touched);
        Ok(())
    }

    /// Adds a card with its sub-tasks, and gives its id.
    pub(super) fn add(&mut self, card: NewTodo) -> anyhow::Result<String> {
        let id = new_note_id(&self.notes);
        let text = written(&card.title, card.description);
        let subtasks = card.subtasks.into_iter().map(|new| self.to_add(new));
        let subtasks = subtasks.collect::<Result<_, _>>()?;
        self.make(|notes| {
            let added = notes.add(id.clone(), text, card.status, subtasks, now())?;
            Ok(added.1)
        })?;
        Ok(id)
    }

    /// Makes the changes of a card, given `status` too when some. The ids of the cards it leaves
    /// come back: its own, then those of the sub-tasks taken out of it, in a row below it.
    pub(super) fn change(
        &mut self,
        card: TodoChange,
        status: Option<NoteStatus>,
    ) -> anyhow::Result<Vec<String>> {
        let id = card.id;
        if let Some(edit) = &card.edit {
            self.edit(&NotePart::own(&id), edit)?;
        }
        if let Some(status) = status {
            self.make(|notes| Ok(notes.set_status(&id, status, now())?.1))?;
        }
        let mut left = vec![id.clone()];
        let mut place = Place::After(id.clone());
        for change in card.subtasks {
            self.change_subtask(&id, &change)?;
            if change.take_out {
                self.take_out(&id, &change.id, &place)?;
                place = Place::After(change.id.clone());
                left.push(change.id);
            }
        }
        for new in card.add_subtasks {
            let subtask = self.to_add(new)?;
            self.make(|notes| notes.add_subtask(&id, subtask, now()))?;
        }
        Ok(left)
    }

    /// Edits a sub-task and gives it a status.
    fn change_subtask(&mut self, card: &str, change: &SubtaskChange) -> anyhow::Result<()> {
        let id = &change.id;
        self.subtask(card, id)?;
        if let Some(edit) = &change.edit {
            let part = NotePart {
                note: card.into(),
                subtask: Some(id.clone()),
            };
            self.edit(&part, edit)?;
        }
        if let Some(status) = change.status {
            let status = subtask_status(status)?;
            self.make(|notes| notes.set_subtask_status(card, id, status, now()))?;
        }
        Ok(())
    }

    /// Makes a sub-task a card with the status it has.
    fn take_out(&mut self, card: &str, id: &str, place: &Place) -> anyhow::Result<()> {
        let status = self.subtask(card, id)?.status.into();
        self.make(|notes| notes.take_subtask_out(card, id, status, place, now()))
    }

    /// Puts cards into another, last and in their order.
    pub(super) fn nest(&mut self, ids: &[String], into: &str) -> anyhow::Result<()> {
        for id in ids {
            self.make(|notes| notes.nest(id, into, now()))?;
        }
        Ok(())
    }

    /// Puts cards at a place in a row, in their order.
    pub(super) fn put(&mut self, ids: &[String], mut place: Place) -> anyhow::Result<()> {
        if let Place::After(other) = &place {
            if ids.contains(other) || !self.notes.note(other).is_some_and(Note::is_open) {
                return Err(Failure::invalid(
                    "place must be top, bottom, or the ID of another card, not done",
                )
                .into());
            }
        }
        for id in ids {
            self.make(|notes| notes.place(id, &place))?;
            place = Place::After(id.clone());
        }
        Ok(())
    }

    /// Edits the text of a card or of a sub-task.
    fn edit(&mut self, part: &NotePart, edit: &Edit) -> anyhow::Result<()> {
        let (id, text) = match &part.subtask {
            None => (&part.note, &self.notes.find(&part.note)?.text),
            Some(id) => (id, &self.subtask(&part.note, id)?.text),
        };
        let text = edited(id, text, edit)?;
        self.make(|notes| Ok(notes.set_text(part, text, now())?.1))
    }

    /// The sub-task `id` of a card, or the refusal that says it is not there.
    fn subtask(&self, card: &str, id: &str) -> anyhow::Result<&Subtask> {
        let mut its_own = self.notes.find(card)?.subtasks.iter();
        let found = its_own.find(|s| s.id == id);
        found.ok_or_else(|| {
            let rule = format!("card {card} has no sub-task {id}, read it again");
            Failure::invalid(rule).into()
        })
    }

    /// `new` as a sub-task to add, with an id of its own.
    fn to_add(&self, new: AddedSubtask) -> Result<Subtask, Failure> {
        let new = NewSubtask {
            text: written(&new.title, new.description),
            status: subtask_status(new.status)?,
        };
        Ok(new_subtask(&self.notes, new))
    }
}

/// The text of a card or of a sub-task written with a title and a description.
fn written(title: &str, description: Option<String>) -> String {
    with_paragraph(title.trim(), &description.unwrap_or_default())
}

/// The text of `id`, a card or a sub-task, after an edit; its title is still one line.
fn edited(id: &str, text: &str, edit: &Edit) -> Result<String, Failure> {
    let Some(old) = &edit.old else {
        return Ok(with_paragraph(text, &edit.new));
    };
    let at = only_passage(text, old).ok_or_else(|| Failure::Passage(id.into()))?;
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
