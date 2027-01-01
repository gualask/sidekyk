//! A book's files: one folder per book, one file per note.
//!
//! ```text
//! <folder>/project.json        { id }   the project's id
//! <folder>/<id>.json           a `Note`
//! <folder>/<image>.<ext>       an image of a note, as given (png, jpg, gif, webp)
//! <folder>/<image>.thumb.png   its thumbnail
//! ```
//!
//! A marked image is a PNG of its own, its JSON naming the image under its marks, whose files
//! stay with it.
//!
//! A project's folder is named after it; the Inbox's is `inbox`, without `project.json`.

mod writes;

use std::collections::{HashMap, HashSet};

use anyhow::Context;
use serde::de::DeserializeOwned;

use super::book::MAX_NOTE_JSON_BYTES;
use super::contracts::{Note, StoredProject};
use super::images::image_of_file;
use super::ports::NotesStorage;
use crate::shared::error::{UserFacingError, UserFacingErrorCode};
use crate::shared::id::{is_id, new_id};

pub(super) use writes::{note_files, write_json};

pub(super) const PROJECT_FILE: &str = "project.json";
/// A note's file: the longest text and a few fields. A longer one would refuse its whole book at
/// the next read, so none is written (`note_files`), whatever its sub-tasks and its record add.
const NOTE_FILE_LIMIT: u64 = MAX_NOTE_JSON_BYTES as u64 + 4096;
pub(super) const OTHER_FILE_LIMIT: u64 = 1024 * 1024;
/// The longest part of a folder's name taken from its project's.
pub(super) const FOLDER_NAME_LIMIT: usize = 40;

pub(super) fn note_file(id: &str) -> String {
    format!("{id}.json")
}

/// The note `file` is the file of (`note_file`), if it is a note's.
fn note_of_file(file: &str) -> Option<&str> {
    file.strip_suffix(".json").filter(|id| is_id(id))
}

/// A folder for a project's notes, named after it to be found by hand: `sidekyk-3f9a2c`.
pub(super) fn folder_name(project: &str) -> String {
    let name: String = project
        .chars()
        .map(|c| match c {
            'a'..='z' | 'A'..='Z' | '0'..='9' | '-' | '_' | '.' => c,
            _ => '-',
        })
        .take(FOLDER_NAME_LIMIT)
        .collect();
    let name = name.trim_matches(['-', '.']);
    let suffix = &new_id()[..6];
    if name.is_empty() {
        format!("project-{suffix}")
    } else {
        format!("{name}-{suffix}")
    }
}

/// Removes the files of images no note of a folder has: left by a note deleted, an image taken
/// out or a note moved, in the session before.
pub(super) fn sweep(storage: &dyn NotesStorage, folder: &str, notes: &[Note], files: &[String]) {
    let kept: HashSet<&str> = notes
        .iter()
        .flat_map(Note::every_image)
        .flat_map(|image| image.ids())
        .collect();
    let unused = files
        .iter()
        .filter(|file| image_of_file(file).is_some_and(|id| !kept.contains(id)));
    for file in unused {
        match storage.remove(folder, file) {
            Ok(()) => tracing::debug!(folder, file, "image of no note removed"),
            Err(error) => {
                tracing::warn!(folder, file, error = %format!("{error:#}"), "image of no note stays");
            }
        }
    }
}

/// The id of the project a folder's notes belong to, from its `project.json`. One that does not
/// read leaves the folder to no project, untouched: its notes are not shown, and the project's
/// next note goes to a new folder.
pub(super) fn project_of(storage: &dyn NotesStorage, folder: &str) -> Option<String> {
    let read = || -> anyhow::Result<Option<String>> {
        let Some(bytes) = storage.read(folder, PROJECT_FILE, OTHER_FILE_LIMIT)? else {
            return Ok(None);
        };
        Ok(Some(serde_json::from_slice::<StoredProject>(&bytes)?.id))
    };
    read().unwrap_or_else(|error| {
        tracing::error!(folder, error = %format!("{error:#}"), "notes of no project: its file does not read");
        None
    })
}

/// Which folder holds each project's notes, by project id: the first by name of the folders that
/// name a project.
pub(super) fn project_folders(
    storage: &dyn NotesStorage,
) -> anyhow::Result<HashMap<String, String>> {
    let mut names = storage.folders()?;
    names.sort_unstable();
    let mut found = HashMap::new();
    for folder in names {
        let Some(project) = project_of(storage, &folder) else {
            continue;
        };
        if found.contains_key(&project) {
            tracing::warn!(folder, "notes of a project already found elsewhere");
            continue;
        }
        found.insert(project, folder);
    }
    Ok(found)
}

/// Why a book is refused, as the user is told: `NotesUnreadable`.
pub(super) fn refusal(cause: anyhow::Error) -> anyhow::Error {
    cause.context(UserFacingError::new(UserFacingErrorCode::NotesUnreadable))
}

/// A file of a book; none when it is not there. One that is not of its form (`contracts`), as
/// another version of Sidekyk may write it, refuses the book: `NotesUnreadable`.
fn read_stored<T: DeserializeOwned>(
    storage: &dyn NotesStorage,
    folder: &str,
    file: &str,
    limit: u64,
) -> anyhow::Result<Option<T>> {
    let Some(bytes) = storage.read(folder, file, limit)? else {
        return Ok(None);
    };
    let stored: T = serde_json::from_slice(&bytes)
        .with_context(|| format!("reading {folder}/{file}"))
        .map_err(refusal)?;
    Ok(Some(stored))
}

/// What a book's folder holds, as read: its notes and the files of its images.
#[derive(Default)]
pub(super) struct FolderFiles {
    pub(super) notes: Vec<Note>,
    pub(super) images: Vec<String>,
}

/// The files of a book's folder. A note's that does not read refuses the book (`read_stored`).
pub(super) fn read_folder(storage: &dyn NotesStorage, folder: &str) -> anyhow::Result<FolderFiles> {
    let mut read = FolderFiles::default();
    for file in storage.files(folder)? {
        if let Some(id) = note_of_file(&file) {
            read.notes.extend(read_note(storage, folder, &file, id)?);
        } else if image_of_file(&file).is_some() {
            read.images.push(file);
        }
    }
    Ok(read)
}

/// The note in `file`, whose name is the note's id.
fn read_note(
    storage: &dyn NotesStorage,
    folder: &str,
    file: &str,
    id: &str,
) -> anyhow::Result<Option<Note>> {
    let stored = read_stored::<Note>(storage, folder, file, NOTE_FILE_LIMIT)?;
    Ok(stored.map(|note| Note {
        id: id.into(),
        ..note
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn folders_are_named_after_their_project() {
        assert!(folder_name("side kyk").starts_with("side-kyk-"));
        assert!(folder_name("Città/casa").starts_with("Citt--casa-"));
        assert!(folder_name("...").starts_with("project-"));
        assert_eq!(folder_name(&"a".repeat(100)).len(), FOLDER_NAME_LIMIT + 7);
    }
}
