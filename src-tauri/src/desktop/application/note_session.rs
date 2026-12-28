//! The main page's live editors and the books changed while the page was hidden.
use std::collections::BTreeSet;
use std::sync::Mutex;

use sidekyk_core::notes::domain::NotesStore;
use sidekyk_core::shared::{id::new_id, sync::lock};
use tauri::{AppHandle, Emitter, Manager};

const NOTES_CHANGED: &str = "notes-changed";

#[derive(Default)]
struct Page {
    id: String,
    editors: BTreeSet<String>,
    hidden: bool,
    missed: BTreeSet<String>,
}

#[derive(Default)]
pub(crate) struct Session(Mutex<Page>);

impl Session {
    pub fn id(&self) -> String {
        lock(&self.0).id.clone()
    }

    pub fn start(&self, store: &NotesStore, page: &str, book: &str, id: &str) -> Option<String> {
        let mut current = lock(&self.0);
        if current.id != page {
            return None;
        }
        let token = new_id();
        store.edit_started(book, id, token.clone());
        current.editors.insert(token.clone());
        Some(token)
    }

    pub fn finish(&self, store: &NotesStore, token: &str) {
        if lock(&self.0).editors.remove(token) {
            store.edit_finished(token);
        }
    }

    pub fn replace(&self, store: &NotesStore) {
        let mut page = lock(&self.0);
        for token in std::mem::take(&mut page.editors) {
            store.edit_finished(&token);
        }
        page.id = new_id();
        page.hidden = false;
        page.missed.clear();
    }

    fn visibility(&self, visible: bool) -> BTreeSet<String> {
        let mut page = lock(&self.0);
        page.hidden = !visible;
        if visible {
            std::mem::take(&mut page.missed)
        } else {
            BTreeSet::new()
        }
    }

    fn notify(&self, book: String) -> Option<String> {
        let mut page = lock(&self.0);
        if page.hidden {
            page.missed.insert(book);
            None
        } else {
            Some(book)
        }
    }
}

pub(crate) fn changed(app: &AppHandle, book: String) {
    if let Some(book) = app.state::<Session>().notify(book) {
        let _ = app.emit(NOTES_CHANGED, [book]);
    }
}

pub(crate) fn visible(app: &AppHandle, visible: bool) {
    let books = app.state::<Session>().visibility(visible);
    if !books.is_empty() {
        let _ = app.emit(NOTES_CHANGED, books);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn hidden_changes_are_reported_once_and_old_pages_cannot_edit() {
        let session = Session::default();
        let store = NotesStore::default();
        let id = session.id();
        let token = session.start(&store, &id, "book", "note").unwrap();
        session.replace(&store);
        assert!(session.start(&store, &id, "book", "note").is_none());
        session.finish(&store, &token);
        session.visibility(false);
        for _ in 0..3 {
            assert!(session.notify("book".into()).is_none());
        }
        assert_eq!(session.visibility(true), BTreeSet::from(["book".into()]));
        assert!(session.visibility(true).is_empty());
        assert_eq!(session.notify("another".into()).as_deref(), Some("another"));
    }
}
