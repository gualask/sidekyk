//! Cursors contain a position and a tag scoped to this book, generation and query.
//! A page retains at most one extra matching row to decide whether to offer a next page.
use std::cmp::Ordering;
use std::hash::BuildHasher;

use serde_json::{json, Value};

use super::{Failure, Note, Operation, Outcome, Reply, Versions};
use crate::notes::domain::agents::{text_window, Status, DEFAULT_ROWS, MAX_ROWS as ROWS};
use crate::notes::domain::book::NoteBook;

const SNIPPET: usize = 160;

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
                return Err(Failure::Missing);
            }
            todos(book, &page, offset, filter, cancelled)
        }
        Operation::GetTodo { id, cursor } => {
            let page = page(versions.key.hash_one(("todo", &id)));
            let offset = page.offset(cursor)?;
            let note = book.note(&id).ok_or(Failure::Missing)?;
            detail(&page, note, offset)
        }
        _ => Err(Failure::Invalid),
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
            .filter(|n| n.list == list.id && n.done.is_none())
            .count();
        rows.push(json!({"id":list.id, "name":list.name, "openCount":open}));
    }
    page.result(
        json!({"project":name, "projectId":project_id, "lists":rows}),
        (end < book.lists.len()).then_some(end),
    )
}

fn order(a: &Note, b: &Note) -> Ordering {
    match (a.done, b.done) {
        (None, None) => a.position.total_cmp(&b.position),
        (Some(a), Some(b)) => b.cmp(&a),
        (a, b) => a.cmp(&b),
    }
}

#[derive(Hash)]
struct Filter<'a> {
    list: &'a str,
    status: Status,
    query: Option<String>,
    limit: usize,
}

impl<'a> Filter<'a> {
    fn new(
        list: &'a str,
        status: Status,
        query: Option<String>,
        limit: Option<usize>,
    ) -> Result<Self, Failure> {
        let limit = limit.unwrap_or(DEFAULT_ROWS);
        if !(1..=ROWS).contains(&limit) || query.as_ref().is_some_and(|s| s.len() > 4096) {
            return Err(Failure::Invalid);
        }
        Ok(Self {
            list,
            status,
            query,
            limit,
        })
    }

    fn includes(&self, note: &Note) -> bool {
        self.list == note.list
            && match self.status {
                Status::Open => note.done.is_none(),
                Status::Done => note.done.is_some(),
                Status::All => true,
            }
    }
}

fn todos(
    book: &NoteBook,
    page: &Page<'_>,
    offset: usize,
    filter: Filter<'_>,
    cancelled: &dyn Fn() -> bool,
) -> Outcome {
    // The cursor names the last row's index in the unchanged book, also the tie breaker.
    let after = offset.checked_sub(1).map(|i| (i, &book.notes[i]));
    let query = filter
        .query
        .as_deref()
        .filter(|q| !q.is_empty())
        .map(str::to_lowercase);
    let mut found: Vec<(usize, &Note)> = Vec::with_capacity(filter.limit + 1);
    for (i, note) in book.notes.iter().enumerate() {
        if cancelled() {
            return Err(Failure::Cancelled);
        }
        if !filter.includes(note) {
            continue;
        }
        if after.is_some_and(|(j, previous)| !order(previous, note).then(j.cmp(&i)).is_lt()) {
            continue;
        }
        // A later tie follows the extra row, so it cannot change this page or its cursor.
        if found
            .get(filter.limit)
            .is_some_and(|(_, last)| !order(last, note).is_gt())
            || query
                .as_ref()
                .is_some_and(|q| !note.text.to_lowercase().contains(q))
        {
            continue;
        }
        if found.len() > filter.limit {
            found.pop();
        }
        let position = found.partition_point(|(_, n)| !order(n, note).is_gt());
        found.insert(position, (i, note));
    }
    todo_rows(page, found, filter.limit)
}

fn todo_rows(page: &Page<'_>, found: Vec<(usize, &Note)>, limit: usize) -> Outcome {
    let next = (found.len() > limit).then(|| found[limit - 1].0 + 1);
    let rows = found.into_iter().take(limit).map(|(_,n)| {
        let mut chars = n.text.chars();
        let text: String = chars.by_ref().take(SNIPPET).collect();
        json!({"id":n.id, "text":text, "truncated":chars.next().is_some(), "done":n.done.is_some(),
               "revision":page.versions.revision(&n.id), "imageCount":n.images.len()})
    }).collect::<Vec<_>>();
    page.result(json!({"todos":rows}), next)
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
    page.result(
        json!({"id":note.id,"listId":note.list,"done":note.done.is_some(),
        "revision":page.versions.revision(&note.id),"text":&note.text[start..end],"images":images}),
        more.then_some(next),
    )
}
