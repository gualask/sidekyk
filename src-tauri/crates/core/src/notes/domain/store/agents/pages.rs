//! Cursors contain a position and a tag scoped to this book, generation and query.
//! A page retains at most one extra matching row to decide whether to offer a next page.
use std::hash::BuildHasher;
use std::ops::Range;

use serde_json::{json, Value};

use super::{Failure, Note, Operation, Outcome, Reply, Versions};
use crate::notes::domain::agents::{
    text_window, StatusFilter, DEFAULT_ROWS, MAX_ROWS as ROWS, SNIPPET,
};
use crate::notes::domain::book::NoteBook;
use crate::notes::domain::status::list_order;
use crate::notes::domain::text::{cut, text_parts};
use crate::notes::domain::NoteStatus;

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
        Operation::ListLists { cursor } => {
            lists(book, page(0), cursor, project_id, name, cancelled)
        }
        Operation::ListTodos {
            list_id,
            status,
            query,
            limit,
            cursor,
        } => {
            let filter = Filter::new(&list_id, status, query, limit)?;
            let page = page(versions.key.hash_one(("todos", &filter)));
            let offset = page.offset(cursor)?;
            if book.list_index(&list_id).is_err() {
                return Err(Failure::Missing(list_id));
            }
            todos(book, &page, offset, filter, cancelled)
        }
        Operation::GetTodo { todo_id, cursor } => {
            let page = page(versions.key.hash_one(("todo", &todo_id)));
            let offset = page.offset(cursor)?;
            let note = book.note(&todo_id).ok_or(Failure::Missing(todo_id))?;
            detail(&page, note, offset)
        }
        _ => unreachable!("not a page: {read:?}"),
    }
}

fn lists(
    book: &NoteBook,
    page: Page<'_>,
    cursor: Option<String>,
    project_id: &str,
    name: &str,
    cancelled: &dyn Fn() -> bool,
) -> Outcome {
    let start = page.offset(cursor)?;
    let end = (start + ROWS).min(book.lists.len());
    let mut rows = Vec::new();
    for list in &book.lists[start..end] {
        if cancelled() {
            return Err(Failure::Cancelled);
        }
        let open = book
            .notes
            .iter()
            .filter(|n| n.list == list.id && n.is_open())
            .count();
        rows.push(json!({"id":list.id, "name":list.name, "openCount":open}));
    }
    page.result(
        json!({"project":name, "projectId":project_id, "lists":rows}),
        (end < book.lists.len()).then_some(end),
    )
}

#[derive(Hash)]
struct Filter<'a> {
    list: &'a str,
    status: StatusFilter,
    query: Option<String>,
    limit: usize,
}

impl<'a> Filter<'a> {
    fn new(
        list: &'a str,
        status: StatusFilter,
        query: Option<String>,
        limit: Option<usize>,
    ) -> Result<Self, Failure> {
        let limit = limit.unwrap_or(DEFAULT_ROWS);
        if !(1..=ROWS).contains(&limit) {
            return Err(Failure::invalid(format!("limit goes from 1 to {ROWS}")));
        }
        Ok(Self {
            list,
            status,
            query,
            limit,
        })
    }

    fn includes(&self, note: &Note) -> bool {
        self.list == note.list && self.status.includes(note.status)
    }

    /// The cards of the page that starts at `offset`, in the list's order, and where the next
    /// page starts, if there is one.
    fn page<'b>(
        &self,
        book: &'b NoteBook,
        offset: usize,
        cancelled: &dyn Fn() -> bool,
    ) -> Result<(Vec<&'b Note>, Option<usize>), Failure> {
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
            if !self.includes(note) {
                continue;
            }
            if after
                .is_some_and(|(j, previous)| !list_order(previous, note).then(j.cmp(&i)).is_lt())
            {
                continue;
            }
            // A later tie follows the extra row, so it cannot change this page or its cursor.
            if found
                .get(self.limit)
                .is_some_and(|(_, last)| !list_order(last, note).is_gt())
                || query
                    .as_ref()
                    .is_some_and(|q| !note.text.to_lowercase().contains(q))
            {
                continue;
            }
            if found.len() > self.limit {
                found.pop();
            }
            let position = found.partition_point(|(_, n)| !list_order(n, note).is_gt());
            found.insert(position, (i, note));
        }
        let next = (found.len() > self.limit).then(|| found[self.limit - 1].0 + 1);
        found.truncate(self.limit);
        Ok((found.into_iter().map(|(_, note)| note).collect(), next))
    }
}

fn todos(
    book: &NoteBook,
    page: &Page<'_>,
    offset: usize,
    filter: Filter<'_>,
    cancelled: &dyn Fn() -> bool,
) -> Outcome {
    let (found, next) = filter.page(book, offset, cancelled)?;
    let queue = to_do(book, filter.list);
    let rows = found
        .into_iter()
        .map(|note| {
            let number = queue.iter().position(|n| n.id == note.id).map(|i| i + 1);
            row(note, number, page.versions)
        })
        .collect::<Vec<_>>();
    page.result(json!({"todos":rows}), next)
}

/// The cards of a list in To do, in the order that numbers them on the board (`noteNumber` in
/// `src/modules/notes/domain/status.ts`).
fn to_do<'a>(book: &'a NoteBook, list: &str) -> Vec<&'a Note> {
    let mut notes = book.in_place(list, "");
    notes.retain(|n| n.status == NoteStatus::Todo);
    notes
}

fn row(note: &Note, number: Option<usize>, versions: &Versions) -> Value {
    let (title, description) = text_parts(&note.text);
    let (title, title_cut) = cut(&note.text[title], SNIPPET);
    let (description, description_cut) = cut(&note.text[description], SNIPPET);
    let mut row = json!({"id":note.id, "title":title, "description":description,
        "truncated":title_cut || description_cut, "status":note.status,
        "revision":versions.revision(&note.id), "imageCount":note.images.len()});
    if let Some(number) = number {
        row["number"] = number.into();
    }
    row
}

fn detail(page: &Page<'_>, note: &Note, offset: usize) -> Outcome {
    // Text bytes and the following image rows share a cursor, even for an image-only card.
    let start = offset.min(note.text.len());
    let (length, image_limit) = text_window(&note.text[start..]);
    let end = start + length;
    let mut images = Vec::new();
    let mut next = end;
    if end == note.text.len() {
        let skip = offset.saturating_sub(end);
        next += skip;
        for image in note.images.iter().skip(skip).take(image_limit) {
            images.push(json!({"id":image.id,"mimeType":image.kind.mime(),"width":image.width,"height":image.height,"bytes":image.bytes}));
            next += 1;
        }
    }
    let more = next < note.text.len() + note.images.len();
    let (title, description) = text_parts(&note.text);
    let here = |part: Range<usize>| {
        let part = note.text.get(part.start.max(start)..part.end.min(end));
        part.unwrap_or_default()
    };
    page.result(
        json!({"id":note.id,"listId":note.list,"status":note.status,
        "revision":page.versions.revision(&note.id),"title":here(title),
        "description":here(description),"images":images}),
        more.then_some(next),
    )
}
