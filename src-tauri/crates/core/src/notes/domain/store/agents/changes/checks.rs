//! What a call can be refused for before any card is read.
use std::collections::HashSet;

use crate::notes::domain::agents::{
    AddedSubtask, Edit, Failure, NewTodos, SubtaskChange, TodoChange, TodoChanges, MAX_ROWS,
};
use crate::notes::domain::{NoteStatus, SubtaskStatus};

pub(super) fn checked_new(new: &NewTodos) -> Result<(), Failure> {
    checked_count(new.todos.len())?;
    new.todos.iter().try_for_each(|card| {
        checked_title(&card.title)?;
        card.subtasks.iter().try_for_each(checked_added)
    })
}

/// Each card and each sub-task is given once, and something to change in it.
pub(super) fn checked_changes(changes: &TodoChanges) -> Result<(), Failure> {
    checked_count(changes.todos.len())?;
    checked_into(changes)?;
    let shared = changes.status.is_some() || changes.place.is_some() || changes.into.is_some();
    let mut seen = HashSet::new();
    let mut once = |id| {
        if seen.insert(id) {
            return Ok(());
        }
        Err(Failure::invalid(format!("{id} is there twice")))
    };
    for card in &changes.todos {
        once(&card.id)?;
        checked_card(card, shared)?;
        for subtask in &card.subtasks {
            once(&subtask.id)?;
            checked_subtask(subtask)?;
        }
    }
    Ok(())
}

fn checked_count(cards: usize) -> Result<(), Failure> {
    if (1..=MAX_ROWS).contains(&cards) {
        return Ok(());
    }
    Err(Failure::invalid(format!(
        "a call takes from 1 to {MAX_ROWS} cards"
    )))
}

/// A card put into another has no place on the board, nor a status but a sub-task's.
fn checked_into(changes: &TodoChanges) -> Result<(), Failure> {
    if changes.into.is_some() && (changes.status.is_some() || changes.place.is_some()) {
        return Err(Failure::invalid(
            "into goes without status and place, the cards go last in the one it names",
        ));
    }
    Ok(())
}

/// A card with something to change, of its own or `shared` by every card of the call.
fn checked_card(change: &TodoChange, shared: bool) -> Result<(), Failure> {
    let own =
        change.edit.is_some() || !(change.add_subtasks.is_empty() && change.subtasks.is_empty());
    if !(shared || own) {
        return Err(Failure::invalid(format!(
            "nothing to change in card {}, give an edit, sub-tasks, a status, a place or into",
            change.id
        )));
    }
    change.edit.iter().try_for_each(checked_edit)?;
    change.add_subtasks.iter().try_for_each(checked_added)
}

fn checked_subtask(change: &SubtaskChange) -> Result<(), Failure> {
    if change.edit.is_none() && change.status.is_none() && !change.take_out {
        return Err(Failure::invalid(format!(
            "nothing to change in sub-task {}, give an edit, a status or takeOut",
            change.id
        )));
    }
    change.edit.iter().try_for_each(checked_edit)?;
    change
        .status
        .map_or(Ok(()), |s| subtask_status(s).map(drop))
}

fn checked_added(new: &AddedSubtask) -> Result<(), Failure> {
    checked_title(&new.title)?;
    subtask_status(new.status).map(drop)
}

/// A status given to a sub-task, if it is one it can have.
pub(super) fn subtask_status(status: NoteStatus) -> Result<SubtaskStatus, Failure> {
    let mut its_own = SubtaskStatus::ALL.into_iter();
    let given = its_own.find(|own| NoteStatus::from(*own) == status);
    given.ok_or_else(|| {
        Failure::invalid(
            "a sub-task is todo, in_progress or done, give question or to_confirm to its card",
        )
    })
}

/// A title is one line: also of a card or a sub-task whose edit changes it.
pub(super) fn checked_title(title: &str) -> Result<(), Failure> {
    if title.trim().lines().count() == 1 {
        return Ok(());
    }
    Err(Failure::invalid("a title is one line, not blank"))
}

fn checked_edit(edit: &Edit) -> Result<(), Failure> {
    match &edit.old {
        Some(old) if old.is_empty() => Err(Failure::invalid(
            "old is empty, leave it out to add new at the end",
        )),
        None if edit.new.trim().is_empty() => {
            Err(Failure::invalid("new is blank, there is nothing to add"))
        }
        _ => Ok(()),
    }
}
