//! What runs on the machine holding the folder: the git CLI, the walk of a folder without git, the
//! filesystem watcher; and the client of the helper that serves them from another machine.

mod folder_size;
mod folder_walk;
pub mod git_cli;
pub mod helper;
mod watch_reports;
pub mod watcher;
mod worktree_files;
pub(crate) mod wslpath;
