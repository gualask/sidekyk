//! Which changes the watcher saw matter to what the app shows: by where they lie (here), which
//! paths git ignores (`ignored`), which a folder without git hides (`changes`), and which folders
//! are watched where the system watches one at a time (`folders`).

mod changes;
mod folders;
mod ignored;

use std::ffi::OsStr;
use std::path::{Component, Path, PathBuf};

pub use changes::FolderChanges;
pub use folders::{Hiding, WatchedFolders};
pub(super) use ignored::git_path;
pub use ignored::{IgnoredPaths, Sorted, Visible};

/// The files of the git dir that change what the app shows: the index (staging), HEAD and refs
/// (branch, commits, ahead/behind). Objects and logs churn on every commit and say nothing new.
const GIT_DIR_FILES: [&str; 5] = ["index", "HEAD", "packed-refs", "FETCH_HEAD", "MERGE_HEAD"];

/// The folders of the git dir that do, watched with all they hold: refs (`reftable` in a repository
/// that keeps them there) and `info/exclude` (which files are untracked).
const GIT_DIR_FOLDERS: [&str; 3] = ["refs", "reftable", "info"];

/// What changed since the last report.
#[derive(Debug, Default, PartialEq)]
pub struct WatchedChanges {
    /// The index, HEAD, refs or the exclude file changed.
    pub git_dir: bool,
    /// Changed paths in the working tree, absolute. Some of them may be ignored by git.
    pub worktree: Vec<PathBuf>,
    /// The system dropped events: any path of the working tree may have changed.
    pub lost: bool,
}

impl WatchedChanges {
    /// After the system dropped events: the git dir's entries may have changed too, if there is
    /// one.
    pub fn lost(has_git_dir: bool) -> Self {
        Self {
            git_dir: has_git_dir,
            worktree: Vec::new(),
            lost: true,
        }
    }

    /// Whether nothing in the batch matters.
    pub fn is_empty(&self) -> bool {
        !self.git_dir && !self.lost && self.worktree.is_empty()
    }
}

/// Sorts the paths the watcher reported (absolute) into the git dir's entries that matter and
/// the working tree's paths; the rest of the git dir (objects, logs, locks) is dropped. A folder
/// without git has no `git_dir`: every path under the root is the working tree's.
pub fn classify<'a>(
    paths: impl Iterator<Item = &'a Path>,
    root: &Path,
    git_dir: Option<&Path>,
) -> WatchedChanges {
    let mut changes = WatchedChanges::default();
    for path in paths {
        if let Some(inside_git_dir) = git_dir.and_then(|git_dir| path.strip_prefix(git_dir).ok()) {
            let is_lock = path.extension().is_some_and(|ext| ext == "lock");
            let first = inside_git_dir.components().next();
            changes.git_dir |=
                !is_lock && matches!(first, Some(Component::Normal(name)) if counts(name));
        } else if path.starts_with(root) {
            changes.worktree.push(path.to_path_buf());
        }
    }
    changes
}

/// Whether an entry right in the git dir changes what the app shows.
fn counts(entry: &OsStr) -> bool {
    let mut names = GIT_DIR_FILES.iter().chain(&GIT_DIR_FOLDERS);
    names.any(|name| entry == *name)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn changes(paths: &[&str], root: &str, git_dir: &str) -> WatchedChanges {
        classify(
            paths.iter().map(Path::new),
            Path::new(root),
            Some(Path::new(git_dir)),
        )
    }

    #[test]
    fn index_refs_and_excludes_count_but_objects_and_locks_do_not() {
        let git_dir_counts = |p: &str| changes(&[p], "/r", "/r/.git").git_dir;

        assert!(git_dir_counts("/r/.git/index"));
        assert!(git_dir_counts("/r/.git/HEAD"));
        assert!(git_dir_counts("/r/.git/refs/heads/main"));
        assert!(git_dir_counts("/r/.git/reftable/tables.list"));
        assert!(git_dir_counts("/r/.git/info/exclude"));
        assert!(!git_dir_counts("/r/.git/index.lock"));
        assert!(!git_dir_counts("/r/.git/refs/heads/main.lock"));
        assert!(!git_dir_counts("/r/.git/reftable/tables.list.lock"));
        assert!(!git_dir_counts("/r/.git/objects/ab/cdef"));
        assert!(!git_dir_counts("/r/.git/logs/HEAD"));
        assert!(!git_dir_counts("/r/.git"));
    }

    #[test]
    fn worktree_paths_are_collected_and_the_git_dir_never_is() {
        assert_eq!(
            changes(
                &[
                    "/r/src/a.ts",
                    "/r/.git/objects/ab",
                    "/elsewhere/a.ts",
                    "/r/target/x.o"
                ],
                "/r",
                "/r/.git"
            ),
            WatchedChanges {
                git_dir: false,
                worktree: vec!["/r/src/a.ts".into(), "/r/target/x.o".into()],
                lost: false,
            }
        );
    }

    #[test]
    fn a_git_dir_outside_the_root_is_still_filtered() {
        let found = changes(
            &[
                "/main/.git/worktrees/wt/index",
                "/main/.git/worktrees/wt/logs/HEAD",
                "/wt/src/a.ts",
            ],
            "/wt",
            "/main/.git/worktrees/wt",
        );
        assert!(found.git_dir);
        assert_eq!(found.worktree, vec![PathBuf::from("/wt/src/a.ts")]);
    }

    #[test]
    fn without_git_every_path_under_the_root_is_the_working_trees() {
        let found = classify(
            ["/r/.git", "/r/notes/a.md", "/elsewhere/b.md"]
                .iter()
                .map(Path::new),
            Path::new("/r"),
            None,
        );
        assert!(!found.git_dir);
        assert_eq!(
            found.worktree,
            vec![PathBuf::from("/r/.git"), PathBuf::from("/r/notes/a.md")]
        );
    }
}
