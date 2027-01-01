//! Notes: plain-text cards on a board, a book of them per project and one for the Inbox, kept by
//! the app (never in a project's folder), one file per note. Where the files are belongs to the
//! layers around it (`NotesStorage`).

pub mod agents;
mod book;
pub mod capture;
mod contracts;
mod files;
mod images;
mod markdown;
mod ports;
mod status;
mod store;
#[cfg(test)]
pub(crate) use store::tests::MemoryStorage;
#[cfg(test)]
mod testing;
mod text;

pub use book::{MAX_NOTE_BYTES, MAX_NOTE_JSON_BYTES, MAX_SUBTASKS};
pub use contracts::{
    Book, ImageKind, ImageTarget, Mark, MarkPoint, MarkedImage, MovedNote, NewSubtask, Note,
    NoteImage, NotePart, NoteStatus, NotesCount, Place, SourceImage, StatusEntry, Subtask,
    SubtaskStatus, INBOX_BOOK,
};
pub use images::{
    as_png, given_images, image_file, prepare, prepare_capture, PreparedImage, MAX_IMAGE_BYTES,
};
pub use markdown::{copy_text, to_markdown, ExportWords, EXPORT_IMAGES};
pub use ports::{GivenFiles, NotesStorage};
pub use status::{board_order, Statuses};
pub use store::{BookNotes, CaptureImage, CaptureWrite, NotesStore};
#[cfg(test)]
pub(crate) use testing::{done_at, test_note, test_subtask};
pub use text::note_title;
