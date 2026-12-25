//! While the window is hidden, the watcher of the folder on screen reports nothing and only marks
//! what it saw, for when the window shows.

use std::path::PathBuf;

use super::LocalFolders;
use crate::project_folder::domain::WatchedChanges;
use crate::shared::sync::lock;

/// More paths than this changed while hidden: every folder is looked at again when the window
/// shows, rather than each path kept.
const MAX_MISSED_PATHS: usize = 1_000;

/// While the window is minimized, hidden or covered, as the app tells, the watcher keeps watching
/// but reports nothing, and only marks what it saw.
#[derive(Default)]
pub(super) struct Visibility {
    pub(super) hidden: bool,
    /// The folder on screen, when its watcher saw a change that may show while hidden.
    pub(super) missed: Option<String>,
    /// Where each folder is watched on its own (inotify), what changed in the working tree while
    /// hidden: the folders it created are watched when the window shows, since no git runs before.
    /// `None` elsewhere.
    pub(super) missed_paths: Option<MissedPaths>,
}

impl Visibility {
    /// A batch of the folder at `root` that may show, seen while hidden.
    pub(super) fn mark_missed(&mut self, root: &str, changes: &WatchedChanges) {
        self.missed = Some(root.to_string());
        if let Some(paths) = self.missed_paths.as_mut() {
            paths.keep(changes);
        }
    }
}

pub(super) enum MissedPaths {
    Paths(Vec<PathBuf>),
    /// Too many to keep, or events dropped: every folder is looked at again.
    TooMany,
}

impl MissedPaths {
    pub(super) const NONE: Self = Self::Paths(Vec::new());

    fn keep(&mut self, changes: &WatchedChanges) {
        let paths = &changes.worktree;
        match self {
            Self::Paths(kept) if !changes.lost && kept.len() + paths.len() <= MAX_MISSED_PATHS => {
                kept.extend_from_slice(paths);
            }
            Self::Paths(_) => *self = Self::TooMany,
            Self::TooMany => {}
        }
    }
}

impl LocalFolders {
    /// `Folders::set_visible`.
    pub(super) fn record_visible(&self, visible: bool) -> Option<String> {
        let mut visibility = lock(&self.visibility);
        visibility.hidden = !visible;
        let missed = if visible {
            visibility.missed.take()
        } else {
            None
        };
        let to_watch = visibility
            .missed_paths
            .as_mut()
            .filter(|_| missed.is_some())
            .map(|paths| std::mem::replace(paths, MissedPaths::NONE));
        drop(visibility);
        if let Some(paths) = to_watch {
            self.watch_missed_folders(paths);
        }
        if visible {
            self.watch_again();
        }
        tracing::debug!(visible, missed = missed.is_some(), "window visibility");
        missed
    }

    /// Watches the folders created while hidden, the git dir's too, off the caller's thread: the
    /// app reports the window showing on its main thread, and the folders wait for the watcher to
    /// start.
    fn watch_missed_folders(&self, missed: MissedPaths) {
        let lost = "the folders created while hidden are not watched";
        self.on_own_thread("missed-folders", lost, move |this| {
            let backend = &*this.backend;
            let mut folders = lock(&this.folders);
            let Some(folders) = folders.as_mut() else {
                return;
            };
            folders.watch_git_dir(backend);
            match missed {
                MissedPaths::Paths(paths) => folders.add_missed(backend, &paths),
                MissedPaths::TooMany => folders.rescan(backend),
            }
        });
    }
}
