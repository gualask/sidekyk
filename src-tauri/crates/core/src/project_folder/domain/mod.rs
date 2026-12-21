//! A project's folder, with or without git: the port to the machine that holds it, its files as
//! the Files panel lists them, which of a watcher's changes show and which folders are watched,
//! and its wire contracts. Without git, its files are hidden by the rules git would apply
//! (`.gitignore`, git's global excludes) and by `.ignore`, without running git
//! (`FolderBackend::walk`, `folder_rules`). `repository` (git's review) builds on it, never
//! the other way.

mod contracts;
pub mod diagram;
#[cfg(test)]
mod fake;
mod name_order;
mod open;
mod ports;
pub mod preview;
mod reading;
pub mod repository;
pub mod search;
mod size;
pub mod syntax;
mod tree;
mod watch;

use std::path::Path;

use serde::{Deserialize, Serialize};

pub use contracts::{
    Directory, DiskChange, FileContent, FileStamp, FolderChangedEvent, FolderInfo, FolderSize,
    RecentFile, RecentFiles, SizeCut, TreeEntry, FOLDER_CHANGED_EVENT,
};

#[cfg(test)]
pub(crate) use fake::FakeBackend;
pub use name_order::compare_names;
pub use open::{
    existing_folder, existing_root, repositories_inside, repository_name, resolve_folder,
    resolve_repository,
};
pub use ports::{
    git_checked, joined, Changed, FolderAdded, FolderBackend, FolderEntry, FolderRules,
    FolderWatcher, GitOutput, PerFolderWatch, Walked, Watch, WorktreeEntry, LITERAL_PATHSPECS,
};
pub use reading::{
    checked_path, cut_at_line, load_file_content, load_file_stamp, load_image, looks_binary,
    MAX_FILE_BYTES, MAX_IMAGE_BYTES, MAX_TREE_PATHS,
};
pub use size::{load_folder_size, SizeLimits, SIZE_LIMITS};
pub use tree::{
    load_file_tree, load_folder_tree, load_ignored_directory, load_recent_files, FileTree,
    IgnoredChanges,
};
pub use watch::{
    classify, FolderChanges, Hiding, IgnoredPaths, Sorted, Visible, WatchedChanges, WatchedFolders,
};

/// What a project's folder is, found where it is read and never stored: a `git init` in it, or
/// its `.git` removed, changes it while the app runs.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum FolderKind {
    /// A `.git` at its root (a folder, or a file for linked worktrees and submodules).
    Repository,
    /// Without git: Files and Notes, no Changes.
    Plain,
}

/// What makes a folder a repository, at its root: a folder, or a file for linked worktrees and
/// submodules.
pub const GIT_ENTRY: &str = ".git";

/// Whether `folder` (relative to `root`, empty for `root` itself) has a `.git` at its root.
pub(crate) fn holds_git(backend: &dyn FolderBackend, root: &Path, folder: &Path) -> bool {
    backend.has_entry(root, &folder.join(GIT_ENTRY))
}

/// What the folder at `root` is, without git; one moved or deleted is `folder_missing`.
pub fn folder_kind(backend: &dyn FolderBackend, root: &Path) -> anyhow::Result<FolderKind> {
    existing_folder(backend, root)?;
    Ok(if holds_git(backend, root, Path::new("")) {
        FolderKind::Repository
    } else {
        FolderKind::Plain
    })
}

/// Never listed, wherever they are: version control's own folders (git, Mercurial, Subversion,
/// Jujutsu, Sapling, repo, CVS) and the files the OS leaves in folders.
const ALWAYS_HIDDEN: [&str; 9] = [
    GIT_ENTRY,
    ".hg",
    ".svn",
    ".jj",
    ".sl",
    ".repo",
    "CVS",
    ".DS_Store",
    "Thumbs.db",
];

/// Whether an entry of this name is never listed.
pub fn always_hidden(name: &std::ffi::OsStr) -> bool {
    ALWAYS_HIDDEN.iter().any(|hidden| name == *hidden)
}

/// Whether the entry at `path` (relative) is never listed: it, or a folder above it, is one
/// `always_hidden` names.
pub fn always_hidden_path(path: &Path) -> bool {
    path.components()
        .any(|name| always_hidden(name.as_os_str()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_folder_kind_goes_as_the_frontend_names_it() {
        assert_eq!(
            serde_json::to_value(FolderKind::Repository).unwrap(),
            "repository"
        );
        assert_eq!(serde_json::to_value(FolderKind::Plain).unwrap(), "plain");
    }
}
