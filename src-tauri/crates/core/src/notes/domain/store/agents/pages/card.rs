//! A card read whole, a reply at a time. Its cursor counts what the card holds in one row: the
//! bytes of its text, its images, then of every sub-task its start, its text and its images.
use std::ops::Range;

use serde_json::{json, Value};

use super::Page;
use crate::notes::domain::agents::{Outcome, MAX_TEXT};
use crate::notes::domain::text::text_parts;
use crate::notes::domain::{Note, NoteImage, Subtask};

/// The bytes of a reply what is not text takes, both levels of escaping included (JSON within a
/// text block): the card's own fields, an image, a sub-task without its text and images.
const ENVELOPE: usize = 512;
const IMAGE: usize = 192;
const SUBTASK: usize = 128;

pub(super) fn detail(page: &Page<'_>, note: &Note, offset: usize) -> Outcome {
    let mut window = Window {
        before: offset,
        end: 0,
        room: MAX_TEXT - ENVELOPE,
        more: false,
    };
    let mut card = window.content(&note.text, &note.images);
    let subtasks = note.subtasks.iter();
    let subtasks: Vec<_> = subtasks.filter_map(|s| window.subtask(s)).collect();
    card["id"] = note.id.as_str().into();
    card["status"] = json!(note.status());
    card["revision"] = page.versions.revision(&note.id).into();
    card["subtasks"] = subtasks.into();
    page.result(card, window.more.then_some(window.end))
}

/// What one reply holds of a card: all that fits from where the last one ended.
struct Window {
    /// How much of the card the replies before had, still to pass over.
    before: usize,
    /// Where in the card this reply ends.
    end: usize,
    /// The bytes left in it.
    room: usize,
    /// Whether something did not fit: nothing after it is in this reply.
    more: bool,
}

impl Window {
    fn content(&mut self, text: &str, images: &[NoteImage]) -> Value {
        let read = self.text(text);
        let (title, description) = text_parts(text);
        let here = |part: Range<usize>| {
            let part = text.get(part.start.max(read.start)..part.end.min(read.end));
            part.unwrap_or_default()
        };
        let images: Vec<_> = self.images(images).iter().map(described).collect();
        json!({"title": here(title), "description": here(description), "images": images})
    }

    /// A sub-task that has anything in this reply: one begun in the reply before comes again by its
    /// id, one with neither text nor images has its start.
    fn subtask(&mut self, subtask: &Subtask) -> Option<Value> {
        let length = 1 + subtask.text.len() + subtask.images.len();
        if self.before >= length {
            self.pass(length);
            return None;
        }
        if !self.takes(SUBTASK) {
            return None;
        }
        if self.pass(1) == 0 {
            self.end += 1;
        }
        let mut told = self.content(&subtask.text, &subtask.images);
        told["id"] = subtask.id.as_str().into();
        told["status"] = json!(subtask.status);
        Some(told)
    }

    /// Where the part of `text` in this reply is.
    fn text(&mut self, text: &str) -> Range<usize> {
        let start = self.pass(text.len());
        let fits = text[start..]
            .chars()
            .take_while(|c| self.takes(escaped(*c)));
        let length: usize = fits.map(char::len_utf8).sum();
        self.end += length;
        start..start + length
    }

    fn images<'a>(&mut self, images: &'a [NoteImage]) -> &'a [NoteImage] {
        let start = self.pass(images.len());
        let fit = images[start..].iter().take_while(|_| self.takes(IMAGE));
        let fit = fit.count();
        self.end += fit;
        &images[start..start + fit]
    }

    /// Passes over what the replies before had of a stretch this long, and says how much.
    fn pass(&mut self, length: usize) -> usize {
        let passed = self.before.min(length);
        self.before -= passed;
        self.end += passed;
        passed
    }

    /// Takes `bytes` of the reply, if it still has them.
    fn takes(&mut self, bytes: usize) -> bool {
        self.more |= bytes > self.room;
        if !self.more {
            self.room -= bytes;
        }
        !self.more
    }
}

/// How many bytes a character takes in a reply.
fn escaped(c: char) -> usize {
    match c {
        '"' | '\\' => 4,
        c if c < ' ' => 7,
        _ => c.len_utf8(),
    }
}

fn described(image: &NoteImage) -> Value {
    json!({"id": image.id, "mimeType": image.kind.mime(), "width": image.width,
        "height": image.height, "bytes": image.bytes})
}
