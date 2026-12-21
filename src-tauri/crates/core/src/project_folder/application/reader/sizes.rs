//! A folder's size summed one at a time: a walk goes on until another is asked for, or its
//! folder leaves the screen.

use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;

use super::LocalFolders;
use crate::project_folder::domain::{self as folder, FolderInfo, FolderSize};
use crate::shared::sync::lock;

/// The walks asked for, and the folder of the last one.
#[derive(Default)]
pub(super) struct SizeRuns {
    /// Counts the walks asked for and stopped: one goes on while it is the last.
    runs: AtomicU64,
    /// The root the last walk sums, until it ends.
    summing: Mutex<Option<(String, u64)>>,
}

impl SizeRuns {
    /// Stops the walk of `root`, if one goes on: its folder left the screen. A walk of a folder
    /// not on screen yet goes on, as it was asked for the folder coming.
    pub(super) fn left_screen(&self, root: &str) {
        if lock(&self.summing)
            .as_ref()
            .is_some_and(|(summed, _)| summed == root)
        {
            self.runs.fetch_add(1, Ordering::Relaxed);
        }
    }

    fn start(&self, root: &str) -> u64 {
        let mut summing = lock(&self.summing);
        let run = self.runs.fetch_add(1, Ordering::Relaxed) + 1;
        *summing = Some((root.to_string(), run));
        run
    }

    fn end(&self, run: u64) {
        let mut summing = lock(&self.summing);
        if summing.as_ref().is_some_and(|(_, last)| *last == run) {
            *summing = None;
        }
    }

    fn is_last(&self, run: u64) -> bool {
        self.runs.load(Ordering::Relaxed) == run
    }
}

impl LocalFolders {
    /// `Folders::folder_size`, the walks one at a time.
    pub(super) fn size_in_turn(&self, info: &FolderInfo) -> anyhow::Result<FolderSize> {
        let run = self.sizes.start(&info.root);
        let size = folder::load_folder_size(&*self.backend, info, &|| !self.sizes.is_last(run));
        self.sizes.end(run);
        size
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_walk_stops_when_another_starts_or_its_folder_leaves_the_screen() {
        let runs = SizeRuns::default();
        let first = runs.start("/a");
        let second = runs.start("/b");
        assert!(!runs.is_last(first) && runs.is_last(second));
        // another folder leaving the screen leaves it alone: it may be the one coming
        runs.left_screen("/a");
        assert!(runs.is_last(second));
        runs.left_screen("/b");
        assert!(!runs.is_last(second));
    }

    #[test]
    fn once_ended_a_walk_is_not_stopped_by_its_folder_leaving() {
        let runs = SizeRuns::default();
        let run = runs.start("/a");
        runs.end(run);
        let before = runs.runs.load(Ordering::Relaxed);
        runs.left_screen("/a");
        assert_eq!(runs.runs.load(Ordering::Relaxed), before);
    }
}
