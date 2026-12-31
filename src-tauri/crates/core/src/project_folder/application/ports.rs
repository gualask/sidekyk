//! How a client names a project's folder: by its id, which the project list resolves
//! (`FolderLookup`, implemented by `crate::projects`), and whether resolving it may start the
//! machine holding it (`Start`).

use std::sync::Arc;

use super::reader::Folders;
use crate::project_folder::domain::FolderInfo;

/// Whether a call may start the machine holding a folder: "a distro starts only when asked: one
/// rule for every way in" (`docs/features/wsl.md`). The reads of the folder opened, a
/// project's Start button and a note's copy may; the projects' rows, the searches, the images and
/// the folders holding a file never do, and fail `distro_stopped` instead. Every read of a folder
/// decides it in `reads.rs`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Start {
    May,
    Never,
}

/// What reads a folder, and the folder as it reads it.
pub struct FolderReader {
    pub reader: Arc<dyn Folders>,
    pub info: FolderInfo,
}

/// A folder of a project the user added, by its id. Any other id is refused.
pub trait FolderLookup: Send + Sync {
    /// What reads the folder `folder_id`, once `start` allows it: `Start::Never` fails
    /// `distro_stopped` for a stopped WSL distro.
    fn folder(&self, folder_id: &str, start: Start) -> anyhow::Result<FolderReader>;
}
