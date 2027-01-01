//! A book's files written after a change, as `files` lays them out.

use super::{note_file, NOTE_FILE_LIMIT};
use crate::notes::domain::book::NoteBook;
use crate::notes::domain::ports::NotesStorage;
use crate::shared::error::{user_facing, UserFacingErrorCode};

pub(in crate::notes::domain) fn write_json(
    storage: &dyn NotesStorage,
    folder: &str,
    file: &str,
    value: &impl serde::Serialize,
) -> anyhow::Result<()> {
    storage.write(folder, file, &serde_json::to_vec_pretty(value)?)
}

/// A note's file as a change leaves it: what is written in it, none for a note no longer there.
pub(in crate::notes::domain) struct NoteFile {
    name: String,
    bytes: Option<Vec<u8>>,
}

/// The files of the notes `ids` names, as `notes` has them now, in that order. One longer than a
/// read takes refuses them all: `NoteTooLong`.
pub(in crate::notes::domain) fn note_files<'a>(
    notes: &NoteBook,
    ids: impl IntoIterator<Item = &'a str>,
) -> anyhow::Result<Vec<NoteFile>> {
    let file = |id: &str| -> anyhow::Result<NoteFile> {
        let bytes = notes.note(id).map(serde_json::to_vec_pretty).transpose()?;
        if bytes
            .as_ref()
            .is_some_and(|b| b.len() as u64 > NOTE_FILE_LIMIT)
        {
            return Err(user_facing(UserFacingErrorCode::NoteTooLong));
        }
        Ok(NoteFile {
            name: note_file(id),
            bytes,
        })
    };
    ids.into_iter().map(file).collect()
}

impl NoteFile {
    /// Writes it in `folder`, or removes it.
    pub(in crate::notes::domain) fn write(
        &self,
        storage: &dyn NotesStorage,
        folder: &str,
    ) -> anyhow::Result<()> {
        match &self.bytes {
            Some(bytes) => storage.write(folder, &self.name, bytes),
            None => storage.remove(folder, &self.name),
        }
    }
}
