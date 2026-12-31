//! What a call can be refused for before any card is read.
use std::collections::HashSet;

use crate::notes::domain::agents::{Edit, Failure, NewTodos, TodoChanges, MAX_ROWS};

pub(super) fn checked_new(new: &NewTodos) -> Result<(), Failure> {
    checked_count(new.todos.len())?;
    new.todos
        .iter()
        .try_for_each(|card| checked_title(&card.title))
}

/// Each card is given once, and something to change in it.
pub(super) fn checked_changes(changes: &TodoChanges) -> Result<(), Failure> {
    checked_count(changes.todos.len())?;
    let shared = changes.status.is_some()
        || changes.list_id.is_some()
        || changes.list_name.is_some()
        || changes.place.is_some();
    let mut seen = HashSet::new();
    for card in &changes.todos {
        let id = &card.id;
        if !seen.insert(id) {
            return Err(Failure::invalid(format!("card {id} is there twice")));
        }
        match &card.edit {
            None if !shared => {
                return Err(Failure::invalid(format!(
                    "nothing to change in card {id}, give an edit, a status, a list or a place"
                )));
            }
            Some(edit) => checked_edit(edit)?,
            None => {}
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

/// A title is one line: also of a card whose edit changes it.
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
