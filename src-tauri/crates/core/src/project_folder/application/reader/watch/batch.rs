//! What each batch of the watcher of the folder on screen means for the caches and the app.

use std::path::Path;
use std::sync::atomic::Ordering;

use super::super::visibility::Visibility;
use super::super::LocalFolders;
use super::folder::{Filter, Watching};
use crate::project_folder::domain::{
    Changed, DiskChange, IgnoredChanges, Sorted, Visible, WatchedChanges,
};
use crate::shared::sync::lock;

/// More paths than this in one batch go as "any may have changed": a burst (a checkout, a
/// dependency install) reads what is open again anyway, and the event stays small.
const MAX_CHANGED_PATHS: usize = 100;

impl LocalFolders {
    /// One batch of the watcher, on its thread; dropped once another folder is put on screen.
    pub(super) fn batch(
        &self,
        generation: u64,
        watched: &Watching,
        filter: &mut Filter,
        changed: &Changed,
        on_change: &dyn Fn(DiskChange),
    ) {
        if watched.kind_changed(&*self.backend, changed) {
            self.watch_other_kind(generation, &watched.root);
            return;
        }
        let changes = watched.changes(changed);
        if changes.is_empty() {
            return;
        }
        filter.settle(&*self.backend, &watched.folder, &changes);
        // held until the batch is settled, so the window cannot show in between and miss it
        let mut visibility = lock(&self.visibility);
        // checked under the lock that `watch` takes after counting, so no mark lands after its reset
        if self.generation.load(Ordering::Relaxed) != generation {
            return;
        }
        if watched.gone(&*self.backend, changed) {
            self.unwatched.store(true, Ordering::Relaxed);
        }
        if visibility.hidden {
            self.mark_while_hidden(&mut visibility, watched, filter, &changes);
            return;
        }
        drop(visibility);
        self.tell_batch(watched, filter, &changes, on_change);
    }

    /// Nobody looks: no `check-ignore`, no refresh, only a mark for when the window shows.
    fn mark_while_hidden(
        &self,
        visibility: &mut Visibility,
        watched: &Watching,
        filter: &mut Filter,
        changes: &WatchedChanges,
    ) {
        let root = watched.root.as_str();
        let sorted = filter.guess(&*self.backend, &changes.worktree);
        let ignored = self.ignored_changes(watched, &sorted.ignored);
        let marked = changes.git_dir
            || changes.lost
            || sorted.visible.any()
            || ignored.tree
            || !ignored.shown.is_empty();
        if marked {
            visibility.mark_missed(root, changes);
            self.forget_tree(root);
            self.forget_contents();
        }
        tracing::debug!(
            git_dir = changes.git_dir,
            worktree_paths = changes.worktree.len(),
            lost = changes.lost,
            marked,
            "watcher batch while hidden"
        );
    }

    /// The window shows: what the batch may have changed is read again when asked for, and a
    /// change that shows is told.
    fn tell_batch(
        &self,
        watched: &Watching,
        filter: &mut Filter,
        changes: &WatchedChanges,
        on_change: &dyn Fn(DiskChange),
    ) {
        let root = watched.root.as_str();
        let sorted = if changes.lost {
            Sorted::unknown()
        } else {
            filter.sort(&*self.backend, &changes.worktree)
        };
        let worktree = sorted.visible;
        let ignored = self.ignored_changes(watched, &sorted.ignored);
        self.watch_batch_folders(changes.git_dir, &worktree, &ignored.opened);
        let visible = changes.git_dir || worktree.any();
        let files = ignored.tree || self.batch_changes_tree(watched, changes.git_dir, &worktree);
        if files {
            self.forget_tree(root);
        }
        tracing::debug!(
            git_dir = changes.git_dir,
            worktree_paths = changes.worktree.len(),
            lost = changes.lost,
            visible,
            files,
            ignored_shown = ignored.shown.len(),
            "watcher batch"
        );
        let Some(change) = change_told(root, changes.git_dir, worktree, ignored) else {
            return;
        };
        // a search in contents leaves ignored files out
        if !change.ignored {
            self.forget_contents();
        }
        on_change(change);
    }

    /// What changes to ignored paths mean for the Files panel of the folder watched: nothing
    /// before its tree is read.
    fn ignored_changes<'a>(&self, watched: &Watching, ignored: &[&'a Path]) -> IgnoredChanges<'a> {
        if ignored.is_empty() {
            return IgnoredChanges::default();
        }
        let trees = lock(&self.trees);
        let Some(cached) = trees.get(&watched.root) else {
            return IgnoredChanges::default();
        };
        let Some(tree) = cached.tree.as_ref() else {
            return IgnoredChanges::default();
        };
        tree.ignored_changes(&*self.backend, &watched.folder, &cached.opened, ignored)
    }

    /// Where each folder is watched on its own, keeps the watches in step with a batch, before the
    /// change is told: the git dir's folders once it changed, the folders the batch created, and
    /// the ignored folders the Files panel read that it made again; every folder is looked at
    /// again when what git ignores may have changed, or the system dropped events.
    fn watch_batch_folders(&self, git_dir: bool, worktree: &Visible, opened: &[&Path]) {
        let mut folders = lock(&self.folders);
        let Some(folders) = folders.as_mut() else {
            return;
        };
        if git_dir {
            folders.watch_git_dir(&*self.backend);
        }
        match worktree {
            Visible::Unknown => folders.rescan(&*self.backend),
            Visible::Paths(paths) => folders.add_created(&*self.backend, paths),
        }
        folders.add_opened(&*self.backend, opened);
    }

    /// Whether a batch of the watcher may have added or removed a file of the tree read.
    fn batch_changes_tree(&self, watched: &Watching, git_dir: bool, visible: &Visible) -> bool {
        let trees = lock(&self.trees);
        let Some(tree) = trees.get(&watched.root).and_then(|c| c.tree.as_ref()) else {
            // nothing read, nothing to read again
            return false;
        };
        git_dir
            || match visible {
                Visible::Unknown => true,
                Visible::Paths(paths) => {
                    tree.may_have_changed(&*self.backend, &watched.folder, paths)
                }
            }
    }
}

/// What a batch tells the frontend, if anything: a change that shows (the git dir, a path not
/// ignored), with the ignored paths shown beside it; else, as `ignored`, an ignored entry coming
/// or going (every folder open listed again) or the ignored paths shown.
fn change_told(
    root: &str,
    git_dir: bool,
    worktree: Visible,
    ignored: IgnoredChanges,
) -> Option<DiskChange> {
    let change = |paths, ignored| DiskChange {
        root: root.to_string(),
        git_dir,
        paths,
        kind_changed: false,
        ignored,
    };
    if git_dir || worktree.any() {
        let paths = match worktree {
            Visible::Paths(mut paths) => {
                paths.extend(ignored.shown);
                Visible::Paths(paths).git_paths(MAX_CHANGED_PATHS)
            }
            Visible::Unknown => None,
        };
        return Some(change(paths, false));
    }
    if ignored.tree {
        return Some(change(None, true));
    }
    if ignored.shown.is_empty() {
        return None;
    }
    let paths = Visible::Paths(ignored.shown).git_paths(MAX_CHANGED_PATHS);
    Some(change(paths, true))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ignored(tree: bool, shown: &[&'static str]) -> IgnoredChanges<'static> {
        IgnoredChanges {
            tree,
            shown: shown.iter().map(|path| Path::new(*path)).collect(),
            opened: Vec::new(),
        }
    }

    fn told(
        git_dir: bool,
        worktree: Visible,
        ignored: IgnoredChanges,
    ) -> Option<(Option<Vec<String>>, bool)> {
        change_told("/r", git_dir, worktree, ignored).map(|change| (change.paths, change.ignored))
    }

    #[test]
    fn a_change_that_shows_carries_the_ignored_paths_shown_beside_it() {
        let worktree = Visible::Paths(vec![Path::new("src/a.ts")]);
        assert_eq!(
            told(false, worktree, ignored(false, &["dist/app.js"])),
            Some((Some(vec!["src/a.ts".into(), "dist/app.js".into()]), false))
        );
        assert_eq!(
            told(true, Visible::Paths(Vec::new()), ignored(false, &[])),
            Some((Some(Vec::new()), false))
        );
    }

    #[test]
    fn ignored_paths_alone_go_as_ignored_and_nothing_shown_tells_nothing() {
        let none = || Visible::Paths(Vec::new());
        assert_eq!(
            told(false, none(), ignored(true, &["dist/app.js"])),
            Some((None, true))
        );
        assert_eq!(
            told(false, none(), ignored(false, &["node_modules/a/index.js"])),
            Some((Some(vec!["node_modules/a/index.js".into()]), true))
        );
        assert_eq!(told(false, none(), ignored(false, &[])), None);
    }
}
