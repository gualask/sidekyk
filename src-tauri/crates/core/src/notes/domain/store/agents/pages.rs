//! Cursors contain a position and a tag scoped to this book, generation and query.
//! A page retains at most one extra matching row to decide whether to offer a next page.
mod card;

use std::hash::BuildHasher;

use serde_json::{json, Value};

use super::{card_of, Failure, Note, Operation, Outcome, Reply, Versions};
use crate::notes::domain::agents::{StatusFilter, DEFAULT_ROWS, MAX_ROWS as ROWS, SNIPPET};
use crate::notes::domain::book::NoteBook;
use crate::notes::domain::status::board_order;
use crate::notes::domain::text::{cut, text_parts};
use crate::notes::domain::{NoteStatus, Subtask, SubtaskStatus};

struct Page<'a> {
    versions: &'a Versions,
    scope: u64,
}

impl Page<'_> {
    fn tag(&self, offset: usize) -> String {
        format!(
            "{offset:x}.{:016x}",
            self.versions.key.hash_one((self.scope, offset))
        )
    }

    fn offset(&self, cursor: Option<String>) -> Result<usize, Failure> {
        let Some(cursor) = cursor else { return Ok(0) };
        let (prefix, _) = cursor.split_once('.').ok_or(Failure::Cursor)?;
        let offset = usize::from_str_radix(prefix, 16).map_err(|_| Failure::Cursor)?;
        if cursor != self.tag(offset) {
            return Err(Failure::Cursor);
        }
        Ok(offset)
    }

    fn result(&self, mut body: Value, next: Option<usize>) -> Outcome {
        if let Some(next) = next {
            body["cursor"] = Value::String(self.tag(next));
        }
        Reply::page(body)
    }
}

pub(super) fn read(
    book: &NoteBook,
    versions: &Versions,
    project_id: &str,
    name: &str,
    read: Operation,
    cancelled: &dyn Fn() -> bool,
) -> Outcome {
    let page = |key: u64| Page {
        versions,
        scope: versions
            .key
            .hash_one((project_id, name, versions.generation, key)),
    };
    match read {
        Operation::ListTodos {
            status,
            query,
            limit,
            cursor,
        } => {
            let filter = Filter::new(status, query, limit)?;
            let page = page(versions.key.hash_one(("todos", &filter)));
            let offset = page.offset(cursor)?;
            let (mut body, next) = todos(book, versions, offset, filter, cancelled)?;
            body["project"] = name.into();
            body["projectId"] = project_id.into();
            page.result(body, next)
        }
        Operation::GetTodo { todo_id, cursor } => {
            let page = page(versions.key.hash_one(("todo", &todo_id)));
            let offset = page.offset(cursor)?;
            card::detail(&page, card_of(book, &todo_id)?, offset)
        }
        _ => unreachable!("not a page: {read:?}"),
    }
}

#[derive(Hash)]
struct Filter {
    status: StatusFilter,
    query: Option<String>,
    limit: usize,
}

impl Filter {
    fn new(
        status: StatusFilter,
        query: Option<String>,
        limit: Option<usize>,
    ) -> Result<Self, Failure> {
        let limit = limit.unwrap_or(DEFAULT_ROWS);
        if !(1..=ROWS).contains(&limit) {
            return Err(Failure::invalid(format!("limit goes from 1 to {ROWS}")));
        }
        Ok(Self {
            status,
            query,
            limit,
        })
    }

    /// The cards of the page that starts at `offset`, in the board's order, and where the next
    /// page starts, if there is one.
    fn page<'a>(
        &self,
        book: &'a NoteBook,
        offset: usize,
        cancelled: &dyn Fn() -> bool,
    ) -> Result<(Vec<&'a Note>, Option<usize>), Failure> {
        // The cursor names the last row's index in the unchanged book, also the tie breaker.
        let after = offset.checked_sub(1).map(|i| (i, &book.notes[i]));
        let query = self
            .query
            .as_deref()
            .filter(|q| !q.is_empty())
            .map(str::to_lowercase);
        let mut found: Vec<(usize, &Note)> = Vec::with_capacity(self.limit + 1);
        for (i, note) in book.notes.iter().enumerate() {
            if cancelled() {
                return Err(Failure::Cancelled);
            }
            if !self.status.includes(note.status()) {
                continue;
            }
            if after
                .is_some_and(|(j, previous)| !board_order(previous, note).then(j.cmp(&i)).is_lt())
            {
                continue;
            }
            // A later tie follows the extra row, so it cannot change this page or its cursor.
            if found
                .get(self.limit)
                .is_some_and(|(_, last)| !board_order(last, note).is_gt())
                || query.as_ref().is_some_and(|q| !mentions(note, q))
            {
                continue;
            }
            if found.len() > self.limit {
                found.pop();
            }
            let position = found.partition_point(|(_, n)| !board_order(n, note).is_gt());
            found.insert(position, (i, note));
        }
        let next = (found.len() > self.limit).then(|| found[self.limit - 1].0 + 1);
        found.truncate(self.limit);
        Ok((found.into_iter().map(|(_, note)| note).collect(), next))
    }
}

/// Whether a card's text has `query`, a phrase in lowercase, or that of one of its sub-tasks.
fn mentions(note: &Note, query: &str) -> bool {
    let theirs = note.subtasks.iter().map(|s| &s.text);
    let mut texts = [&note.text].into_iter().chain(theirs);
    texts.any(|text| text.to_lowercase().contains(query))
}

/// The rows of a page of cards beside how many of the board's are open, and where the next page
/// starts, if there is one.
fn todos(
    book: &NoteBook,
    versions: &Versions,
    offset: usize,
    filter: Filter,
    cancelled: &dyn Fn() -> bool,
) -> Result<(Value, Option<usize>), Failure> {
    let (found, next) = filter.page(book, offset, cancelled)?;
    let queue = to_do(book);
    let rows = found
        .into_iter()
        .map(|note| {
            let number = queue.iter().position(|n| n.id == note.id).map(|i| i + 1);
            row(note, number, versions)
        })
        .collect::<Vec<_>>();
    Ok((json!({"openCount":book.count().open, "todos":rows}), next))
}

/// The cards in To do, in the order that numbers them on the board (`noteNumber` in
/// `src/modules/notes/domain/status.ts`).
fn to_do(book: &NoteBook) -> Vec<&Note> {
    let mut notes = book.in_place(None);
    notes.retain(|n| n.status() == NoteStatus::Todo);
    notes
}

fn row(note: &Note, number: Option<usize>, versions: &Versions) -> Value {
    let (title, description) = text_parts(&note.text);
    let (title, title_cut) = cut(&note.text[title], SNIPPET);
    let (description, description_cut) = cut(&note.text[description], SNIPPET);
    let mut row = json!({"id":note.id, "title":title, "description":description,
        "truncated":title_cut || description_cut, "status":note.status(),
        "revision":versions.revision(&note.id), "imageCount":note.images.len()});
    if let Some(number) = number {
        row["number"] = number.into();
    }
    if !note.subtasks.is_empty() {
        let done = |s: &&Subtask| s.status == SubtaskStatus::Done;
        row["subtaskCount"] = note.subtasks.len().into();
        row["subtasksDone"] = note.subtasks.iter().filter(done).count().into();
    }
    row
}
