//! The folder a watcher watches: where it is, what a batch says of it (`Watching`), and which of its
//! changes show (`Filter`).

use std::path::{Path, PathBuf};

use crate::project_folder::domain::{
    classify, folder_kind, resolve_repository, Changed, FolderBackend, FolderChanges, FolderKind,
    IgnoredPaths, Sorted, WatchedChanges, GIT_ENTRY,
};

/// The folder a watcher watches.
pub(super) struct Watching {
    /// As the caller names it: what is kept of the folder is by this root.
    pub(super) root: String,
    /// As git, or the system for a folder without git, names it: where the watcher's paths are.
    pub(super) folder: PathBuf,
    /// `None` for a folder without git.
    pub(super) git_dir: Option<PathBuf>,
}

impl Watching {
    /// Whether a batch brought or took the `.git` at the root, so the folder is now the other
    /// kind. No git runs.
    pub(super) fn kind_changed(&self, backend: &dyn FolderBackend, changed: &Changed) -> bool {
        let watched_as = if self.git_dir.is_some() {
            FolderKind::Repository
        } else {
            FolderKind::Plain
        };
        may_name(changed, &self.folder.join(GIT_ENTRY))
            && folder_kind(backend, &self.folder).is_ok_and(|kind| kind != watched_as)
    }

    /// Whether a batch says that the folder itself went: its watch may have gone with it.
    pub(super) fn gone(&self, backend: &dyn FolderBackend, changed: &Changed) -> bool {
        may_name(changed, &self.folder) && folder_kind(backend, &self.folder).is_err()
    }

    /// What a batch changed, by where it lies in the folder. No git runs.
    pub(super) fn changes(&self, changed: &Changed) -> WatchedChanges {
        match changed {
            Changed::Paths(paths) => classify(
                paths.iter().map(PathBuf::as_path),
                &self.folder,
                self.git_dir.as_deref(),
            ),
            Changed::Unknown => WatchedChanges::lost(self.git_dir.is_some()),
        }
    }
}

/// Whether `path` is among a batch's, or may be among the events dropped.
fn may_name(changed: &Changed, path: &Path) -> bool {
    match changed {
        Changed::Paths(paths) => paths.iter().any(|changed| changed == path),
        Changed::Unknown => true,
    }
}

/// Which changes show: git's answer for a repository, the walk's rules for a folder without git.
pub(super) enum Filter {
    Git(IgnoredPaths),
    Rules(FolderChanges),
}

impl Filter {
    /// Which of these changes show, and which the rules hide.
    pub(super) fn sort<'a>(
        &mut self,
        backend: &dyn FolderBackend,
        changed: &'a [PathBuf],
    ) -> Sorted<'a> {
        match self {
            Self::Git(ignored) => ignored.sort(backend, changed),
            Self::Rules(changes) => changes.sort(backend, changed),
        }
    }

    /// Which of these changes may show, and which the rules hide for sure, while the window is
    /// hidden: no git runs.
    pub(super) fn guess<'a>(
        &mut self,
        backend: &dyn FolderBackend,
        changed: &'a [PathBuf],
    ) -> Sorted<'a> {
        match self {
            Self::Git(ignored) => ignored.guess(backend, changed),
            Self::Rules(changes) => changes.sort(backend, changed),
        }
    }

    /// Drops what a batch's changes may have made wrong.
    pub(super) fn settle(
        &mut self,
        backend: &dyn FolderBackend,
        folder: &Path,
        changes: &WatchedChanges,
    ) {
        if changes.lost {
            self.start_over(backend, folder);
        } else if changes.git_dir {
            // The index may now track a file in an ignored directory, or the excludes changed.
            self.forget();
        }
    }

    /// The index or the excludes may have changed what git ignores.
    fn forget(&mut self) {
        if let Self::Git(ignored) = self {
            ignored.forget();
        }
    }

    /// The system dropped events: nothing learned holds, and the rules of a folder without git
    /// are read again.
    fn start_over(&mut self, backend: &dyn FolderBackend, folder: &Path) {
        match self {
            Self::Git(ignored) => ignored.forget(),
            Self::Rules(changes) => *changes = FolderChanges::new(backend, folder.to_path_buf()),
        }
    }
}

/// The folder at `root` as git, or the system for a folder without git, names it, and which of
/// its changes show.
pub(super) fn watched_folder(
    backend: &dyn FolderBackend,
    root: &str,
) -> anyhow::Result<(Watching, Filter)> {
    let (folder, git_dir, filter) = match folder_kind(backend, Path::new(root))? {
        FolderKind::Repository => {
            let resolved = resolve_repository(backend, Path::new(root))?;
            let folder = PathBuf::from(resolved.info.root);
            let filter = Filter::Git(IgnoredPaths::new(folder.clone()));
            (folder, Some(resolved.git_dir), filter)
        }
        FolderKind::Plain => {
            let folder = backend
                .real_path(Path::new(root))
                .unwrap_or_else(|| PathBuf::from(root));
            let filter = Filter::Rules(FolderChanges::new(backend, folder.clone()));
            (folder, None, filter)
        }
    };
    let watched = Watching {
        root: root.to_string(),
        folder,
        git_dir,
    };
    Ok((watched, filter))
}
